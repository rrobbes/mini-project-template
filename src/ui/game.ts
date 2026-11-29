// UI Phaser — DEFLECT v0.2 « Neon Cyber / Cosmic Energy ».
// La scène lit l'état du moteur (jamais d'écriture directe) et l'affiche avec
// interpolation entre les pas de simulation (60 Hz fixes), pour un rendu fluide
// quelle que soit la cadence d'affichage. Tous les effets visuels et sonores
// sont déclenchés par des changements observés dans l'état moteur : ils ne
// participent jamais à la simulation déterministe.
import Phaser from 'phaser';
import {
  createInitialState,
  step,
  GameState,
  Command,
  GameMode,
  BALANCE,
  WORLD_SIZE,
  CORE_RADIUS,
  PADDLE_DISTANCE,
  clampLevel,
} from '../engine';
import { mouseCommand, freeMouseCommand } from '../controls/mouse';
import { WebcamController } from '../controls/webcam';
import { buildTextures } from './textures';
import { PALETTE, FONTS } from './palette';
import { initAudio, playBounce, playExplosion, playHit, playUiClick } from './audio';
import { t, getLang, setLang, Lang } from './i18n';

const DT = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;
const R = WORLD_SIZE / 2;
const BEST_KEY = 'deflect.best';

type Phase = 'start' | 'settings' | 'playing' | 'gameover';
type ControlMode = 'mouse' | 'webcam';

/** Un projectile menace-t-il le noyau (s'en rapproche) ? Purement visuel. */
function isThreat(state: GameState, id: number): boolean {
  const p = state.projectiles.find((x) => x.id === id);
  if (!p) return false;
  const dx = state.core.pos.x - p.pos.x;
  const dy = state.core.pos.y - p.pos.y;
  return p.vel.x * dx + p.vel.y * dy > 0;
}

export class DeflectScene extends Phaser.Scene {
  // ── Simulation (lecture seule) ────────────────────────────────────────────
  private state!: GameState;
  private accumulator = 0;
  private seed = 1;
  private phase: Phase = 'start';
  /** Mode de jeu choisi à l'écran de départ (décision D1 : les deux existent). */
  private gameMode: GameMode = 'circular';
  /** Niveau de difficulté choisi à l'écran de départ (1..N, voir BALANCE.levels). */
  private level: number = BALANCE.defaultLevel;

  // État interpolé pour le rendu (état juste avant le dernier pas).
  private prevAngle = 0;
  private prevShield = { x: 0, y: 0 };
  private prevPos = new Map<number, { x: number; y: number }>();

  // ── Objets de rendu ──────────────────────────────────────────────────────
  private coreGroup!: Phaser.GameObjects.Container;
  private coreGlow!: Phaser.GameObjects.Image;
  private coreOrb!: Phaser.GameObjects.Image;
  private coreRingA!: Phaser.GameObjects.Image;
  private coreRingB!: Phaser.GameObjects.Image;
  private paddleGfx!: Phaser.GameObjects.Graphics;
  private trailGfx!: Phaser.GameObjects.Graphics;
  private projectiles = new Map<number, Phaser.GameObjects.Image>();
  private trailHistory: number[] = [];
  private paddleFlash = 0;
  private lastAngle = 0;
  private prevThreat = new Map<number, boolean>();
  private prevLives: number = BALANCE.coreLives;

  // ── HUD et écrans ────────────────────────────────────────────────────────
  private hudScoreLabel!: Phaser.GameObjects.Text;
  private hudScore!: Phaser.GameObjects.Text;
  private hudBestLabel!: Phaser.GameObjects.Text;
  private hudBest!: Phaser.GameObjects.Text;
  private hudTime!: Phaser.GameObjects.Text;
  private hudLevel!: Phaser.GameObjects.Text;
  private startScreen?: Phaser.GameObjects.Container;
  private settingsScreen?: Phaser.GameObjects.Container;
  private overScreen?: Phaser.GameObjects.Container;
  private levelButtons: Phaser.GameObjects.Container[] = [];
  private langButtons: Phaser.GameObjects.Container[] = [];
  private lastScoreText = '';
  private lastTimeText = '';
  private lastLevelText = '';
  private lastLang = '';
  private lastLives = -1;
  private lifeDots: Phaser.GameObjects.Image[] = [];
  private best = 0;

  // ── Fond plein écran ─────────────────────────────────────────────────────
  private bgRect!: Phaser.GameObjects.Rectangle;
  private bgGlow!: Phaser.GameObjects.Image;
  private bgStars!: Phaser.GameObjects.Image;

  // ── Contrôles (souris / webcam) ──────────────────────────────────────────
  private controlMode: ControlMode = 'mouse';
  private defaultControl: ControlMode = 'mouse';
  private webcam: WebcamController | null = null;
  private starting = false;
  private hudControl!: Phaser.GameObjects.Text;
  private toast?: Phaser.GameObjects.Text;
  /**
   * Dernière position de la souris en coordonnées jeu, suivie sur toute la
   * fenêtre (window) et pas seulement sur le canvas carré : toute la zone
   * d'écran reste jouable, même dans les bandes autour du canvas (Scale.FIT).
   */
  private pointerWorld = { x: R, y: R };

  constructor() {
    super('deflect');
  }

  create(): void {
    // ?control=webcam présélectionne la webcam comme contrôle par défaut.
    if (new URLSearchParams(window.location.search).get('control') === 'webcam') {
      this.defaultControl = 'webcam';
    }
    // ?mode=free présélectionne le mode « Bouclier libre ».
    if (new URLSearchParams(window.location.search).get('mode') === 'free') {
      this.gameMode = 'free';
    }
    buildTextures(this);
    this.loadBest();
    this.buildArena();
    this.buildCore();
    this.paddleGfx = this.add.graphics();
    this.trailGfx = this.add.graphics();
    this.buildHud();
    this.state = createInitialState(this.seed++, this.gameMode);
    this.showStartScreen();

    // Clic n'importe où : initialise l'audio (politique d'autoplay),
    // espace : démarrage rapide avec le contrôle par défaut.
    this.input.on('pointerdown', () => initAudio());
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (this.phase === 'start') void this.startWithControl(this.defaultControl);
    });
    // Souris suivie sur toute la fenêtre (le canvas FIT est un carré centré :
    // les bandes autour restent jouables grâce à cette conversion manuelle).
    window.addEventListener('pointermove', (e) => {
      this.pointerWorld = this.toGameCoords(e.clientX, e.clientY);
    });
  }

  /** Convertit une position client (fenêtre) en coordonnées jeu du monde 800x800. */
  private toGameCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.game.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (this.scale.gameSize.width / rect.width),
      y: (clientY - rect.top) * (this.scale.gameSize.height / rect.height),
    };
  }

  // ── Construction des couches visuelles ───────────────────────────────────

  private buildArena(): void {
    // Le monde 800x800 reste centré (Scale.FIT), mais les couches de fond
    // couvrent toute la fenêtre : le jeu occupe l'écran entier, sans bandes.
    this.bgRect = this.add.rectangle(R, R, WORLD_SIZE, WORLD_SIZE, 0x050811).setDepth(-10);
    this.bgGlow = this.add.image(R, R, 'bg-glow').setDepth(-9);
    this.bgStars = this.add.image(R, R, 'starfield').setAlpha(0.9).setDepth(-8);
    this.add.image(R, R, 'grid').setDepth(-7);
    this.add.image(R, R, 'rings').setDepth(-7);
    // Léger mouvement parallaxe du champ d'étoiles.
    this.tweens.add({
      targets: this.bgStars,
      x: R - 10,
      y: R - 6,
      duration: 9000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.layoutBackground();
    this.scale.on('resize', () => this.layoutBackground());
  }

  /**
   * Étire les couches de fond sur tout le canvas. En Scale.FIT, le canvas
   * montre exactement le monde 800x800 (carré centré dans la fenêtre) : les
   * bandes autour sont remplies par le dégradé CSS du parent (index.html),
   * l'application occupe donc l'écran entier.
   */
  private layoutBackground(): void {
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    this.bgRect.setSize(w, h);
    this.bgGlow.setDisplaySize(w, h);
    this.bgStars.setDisplaySize(w * 1.15, h * 1.15);
  }

  private buildCore(): void {
    const ring = (radius: number, alpha: number): Phaser.GameObjects.Image => {
      const key = `core-ring-${radius}`;
      if (!this.textures.exists(key)) {
        const g = this.make.graphics({ x: 0, y: 0 }, false);
        g.lineStyle(3, PALETTE.core, 1);
        g.beginPath();
        g.arc(R, R, radius, 0, (Math.PI * 4) / 3, false);
        g.strokePath();
        g.lineStyle(2, PALETTE.core, 0.7);
        g.beginPath();
        g.arc(R, R, radius - 6, Math.PI, (Math.PI * 7) / 3, false);
        g.strokePath();
        g.generateTexture(key, WORLD_SIZE, WORLD_SIZE);
        g.destroy();
      }
      return this.add.image(R, R, key).setAlpha(alpha);
    };
    this.coreRingA = ring(52, 0.5);
    this.coreRingB = ring(66, 0.3);

    // Sphère énergétique : halo large + orbe cyan + centre blanc.
    this.coreGlow = this.add.image(R, R, 'glow').setScale(0.55).setTint(PALETTE.core).setAlpha(0.5);
    this.coreGroup = this.add.container(R, R);
    this.coreOrb = this.add.image(0, 0, 'glow').setScale(0.16).setTint(PALETTE.core);
    this.coreGroup.add([this.coreOrb, this.add.image(0, 0, 'glow').setScale(0.07)]);

    // Particules orbitales.
    for (let i = 0; i < 4; i++) {
      const dot = this.add.image(0, 0, 'particle').setScale(0.7).setTint(PALETTE.core).setAlpha(0.8);
      this.coreGroup.add(dot);
      const base = (i * Math.PI) / 2;
      const orbit = (t: number) => {
        const a = base + t;
        dot.setPosition(Math.cos(a) * 40, Math.sin(a) * 40);
      };
      orbit(base);
      this.tweens.addCounter({
        from: 0,
        to: Math.PI * 2,
        duration: 2600 + i * 900,
        repeat: -1,
        onUpdate: (t) => orbit(t.getValue() ?? 0),
      });
    }
    void CORE_RADIUS;
  }

  private buildHud(): void {
    const hudStyle = (size: number, color: string) => ({
      fontFamily: FONTS.hud,
      fontSize: `${size}px`,
      color,
      fontStyle: '700',
    });
    this.add
      .text(R, 30, 'D E F L E C T', { fontFamily: FONTS.title, fontSize: '21px', color: PALETTE.textDim })
      .setOrigin(0.5);
    // Vies : une pastille cyan par vie restante, sous le titre.
    this.lifeDots = Array.from({ length: BALANCE.coreLives }, (_, i) =>
      this.add
        .image(R + (i - (BALANCE.coreLives - 1) / 2) * 20, 52, 'particle')
        .setScale(0.65)
        .setTint(PALETTE.core),
    );
    this.hudScoreLabel = this.add.text(24, 18, t('hud.score'), hudStyle(12, PALETTE.textDim)).setAlpha(0.85);
    this.hudScore = this.add.text(24, 32, '0', hudStyle(26, PALETTE.text));
    this.hudBestLabel = this.add.text(WORLD_SIZE - 24, 18, t('hud.record'), hudStyle(12, PALETTE.textDim)).setOrigin(1, 0).setAlpha(0.85);
    this.hudBest = this.add.text(WORLD_SIZE - 24, 32, String(this.best), hudStyle(26, PALETTE.text)).setOrigin(1, 0);
    this.hudTime = this.add.text(R, WORLD_SIZE - 26, '', hudStyle(15, PALETTE.textDim)).setOrigin(0.5, 1);
    this.hudControl = this.add.text(24, WORLD_SIZE - 26, '', hudStyle(12, PALETTE.textDim)).setOrigin(0, 1);
    this.hudLevel = this.add.text(WORLD_SIZE - 24, WORLD_SIZE - 26, '', hudStyle(12, PALETTE.textDim)).setOrigin(1, 1);
    this.setControlMode(this.controlMode);
  }

  // ── Écrans (démarrage / game over) ────────────────────────────────────────

  /** Texture de fond d'un bouton, mise en cache par taille et par état actif. */
  private btnTexture(w: number, h: number, active: boolean): string {
    const key = `btn-bg-${w}x${h}-${active ? 'on' : 'off'}`;
    if (!this.textures.exists(key)) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(active ? PALETTE.core : PALETTE.atmosphereHex, active ? 1 : 0.9);
      g.fillRoundedRect(2, 2, w, h, 12);
      g.lineStyle(1, PALETTE.core, 0.8);
      g.strokeRoundedRect(2, 2, w, h, 12);
      g.generateTexture(key, w + 4, h + 4);
      g.destroy();
    }
    return key;
  }

  /** Largeur réelle d'un libellé dans la police des boutons. */
  private measureLabel(label: string, fontSize: number): number {
    const probe = this.add.text(0, 0, label, { fontFamily: FONTS.title, fontSize: `${fontSize}px` });
    const w = probe.width;
    probe.destroy();
    return w;
  }

  /**
   * Bouton dont la largeur s'ajuste au texte (plus de texte tronqué) :
   * w = max(160, largeur du libellé + marge), hauteur selon la taille de police.
   */
  private makeButton(
    label: string,
    y: number,
    onClick: () => void,
    opts: { x?: number; active?: boolean; fontSize?: number } = {},
  ): Phaser.GameObjects.Container {
    const fontSize = opts.fontSize ?? 20;
    const active = opts.active ?? false;
    const h = fontSize > 18 ? 54 : 44;
    const w = Math.max(160, Math.ceil(this.measureLabel(label, fontSize)) + 56);
    const btnBg = this.add.image(2, 2, this.btnTexture(w, h, active));
    const txt = this.add
      .text(0, 0, label, {
        fontFamily: FONTS.title,
        fontSize: `${fontSize}px`,
        color: active ? '#050811' : PALETTE.text,
      })
      .setOrigin(0.5);
    const container = this.add.container(opts.x ?? R, y, [btnBg, txt]);
    container.setSize(w, h).setInteractive({ useHandCursor: true });
    container.on('pointerover', () => this.tweens.add({ targets: container, scale: 1.06, duration: 120 }));
    container.on('pointerout', () => this.tweens.add({ targets: container, scale: 1, duration: 120 }));
    container.on('pointerdown', () => {
      initAudio();
      playUiClick();
      onClick();
    });
    return container;
  }

  /** Met à jour le libellé et l'état actif d'un bouton (la taille suit le texte). */
  private refreshButton(btn: Phaser.GameObjects.Container, label: string, active: boolean): void {
    const bg = btn.list[0] as Phaser.GameObjects.Image;
    const txt = btn.list[1] as Phaser.GameObjects.Text;
    const fontSize = parseInt(String(txt.style.fontSize ?? '20px'), 10) || 20;
    txt.setText(label);
    txt.setColor(active ? '#050811' : PALETTE.text);
    const w = Math.max(160, Math.ceil(txt.width) + 56);
    bg.setTexture(this.btnTexture(w, btn.height, active));
    btn.setSize(w, btn.height);
  }

  private fadeOutScreen(screen: Phaser.GameObjects.Container): void {
    screen.getAll().forEach((obj) => {
      const interactive = obj as Phaser.GameObjects.Container;
      if (typeof interactive.disableInteractive === 'function') interactive.disableInteractive();
    });
    this.tweens.add({ targets: screen, alpha: 0, duration: 200, onComplete: () => screen.destroy() });
  }

  private showStartScreen(): void {
    this.phase = 'start';
    const dim = this.add.graphics().fillStyle(0x050811, 0.45).fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
    const title = this.add
      .text(R, 300, 'D E F L E C T', { fontFamily: FONTS.title, fontSize: '64px', color: PALETTE.text })
      .setOrigin(0.5);
    const sub = this.add
      .text(R, 368, t('start.sub'), {
        fontFamily: FONTS.hud,
        fontSize: '17px',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);
    const livesInfo = this.add
      .text(R, 394, t('start.lives'), {
        fontFamily: FONTS.hud,
        fontSize: '15px',
        color: PALETTE.danger,
      })
      .setOrigin(0.5);
    const hint = this.add
      .text(
        R,
        420,
        this.defaultControl === 'webcam' ? t('start.hintWebcam') : t('start.hintMouse'),
        {
          fontFamily: FONTS.hud,
          fontSize: '14px',
          color: PALETTE.textDim,
        },
      )
      .setOrigin(0.5);

    // Choix du niveau de difficulté (1..N) — appliqué par le moteur.
    const levelLabel = this.add
      .text(R, 448, t('start.levelLabel'), {
        fontFamily: FONTS.hud,
        fontSize: '13px',
        fontStyle: '700',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);
    this.levelButtons = [];
    this.layoutToggleRow(
      BALANCE.levels.map((_, i) => i + 1),
      (n) => t(`level.${n}`),
      480,
      (n) => this.selectLevel(n),
      this.levelButtons,
      (n) => this.level === n,
    );

    const btnMouse = this.makeButton(t('start.playMouse'), 538, () => void this.startWithControl('mouse'));
    const btnWebcam = this.makeButton(t('start.playWebcam'), 600, () => void this.startWithControl('webcam'));

    // Sélecteur de mode (décision D1) : circulaire par défaut, libre au choix.
    const modeInfo = this.add
      .text(R, 648, '', { fontFamily: FONTS.hud, fontSize: '14px', color: PALETTE.textDim })
      .setOrigin(0.5);
    const modeLabel = () =>
      this.gameMode === 'free' ? t('start.modeLabel.free') : t('start.modeLabel.circular');
    const btnMode = this.makeButton(modeLabel(), 694, () => {
      this.gameMode = this.gameMode === 'free' ? 'circular' : 'free';
      this.refreshButton(btnMode, modeLabel(), false);
      modeInfo.setText(
        this.gameMode === 'free' ? t('start.modeInfo.free') : t('start.modeInfo.circular'),
      );
    });
    modeInfo.setText(
      this.gameMode === 'free' ? t('start.modeInfo.free') : t('start.modeInfo.circular'),
    );

    const btnSettings = this.makeButton(t('start.settings'), 752, () => this.showSettingsScreen());

    this.startScreen = this.add
      .container(0, 0, [
        dim,
        title,
        sub,
        livesInfo,
        hint,
        levelLabel,
        ...this.levelButtons,
        btnMouse,
        btnWebcam,
        modeInfo,
        btnMode,
        btnSettings,
      ])
      .setAlpha(0);
    this.tweens.add({ targets: this.startScreen, alpha: 1, duration: 400 });
  }

  /** Rangée horizontale de petits boutons à sélection exclusive (niveau, langue). */
  private layoutToggleRow<T>(
    values: T[],
    label: (v: T) => string,
    y: number,
    onPick: (v: T) => void,
    store: Phaser.GameObjects.Container[],
    isActive: (v: T) => boolean,
  ): void {
    const fontSize = 15;
    const labels = values.map(label);
    const widths = labels.map((l) => Math.max(110, Math.ceil(this.measureLabel(l, fontSize)) + 40));
    const gap = 14;
    const total = widths.reduce((a, b) => a + b, 0) + gap * (values.length - 1);
    let x = R - total / 2;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      store.push(
        this.makeButton(labels[i], y, () => onPick(v), {
          x: x + widths[i] / 2,
          active: isActive(v),
          fontSize,
        }),
      );
      x += widths[i] + gap;
    }
  }

  private selectLevel(n: number): void {
    this.level = clampLevel(n);
    this.levelButtons.forEach((btn, i) => this.refreshButton(btn, t(`level.${i + 1}`), this.level === i + 1));
  }

  // ── Écran des paramètres (choix de la langue) ────────────────────────────

  private showSettingsScreen(): void {
    if (this.phase !== 'start') return;
    this.phase = 'settings';
    if (this.startScreen) {
      this.fadeOutScreen(this.startScreen);
      this.startScreen = undefined;
    }
    const dim = this.add.graphics().fillStyle(0x050811, 0.55).fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
    const title = this.add
      .text(R, 300, t('params.title'), { fontFamily: FONTS.title, fontSize: '40px', color: PALETTE.text })
      .setOrigin(0.5);
    const langLabel = this.add
      .text(R, 372, t('params.language'), {
        fontFamily: FONTS.hud,
        fontSize: '14px',
        fontStyle: '700',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);
    this.langButtons = [];
    const langs: Lang[] = ['fr', 'en'];
    this.layoutToggleRow(
      langs,
      (l) => t(`params.lang.${l}`),
      424,
      (l) => this.selectLang(l),
      this.langButtons,
      (l) => getLang() === l,
    );
    const btnBack = this.makeButton(t('params.back'), 500, () => {
      if (this.settingsScreen) {
        this.fadeOutScreen(this.settingsScreen);
        this.settingsScreen = undefined;
      }
      this.showStartScreen();
    });
    this.settingsScreen = this.add
      .container(0, 0, [dim, title, langLabel, ...this.langButtons, btnBack])
      .setAlpha(0);
    this.tweens.add({ targets: this.settingsScreen, alpha: 1, duration: 300 });
  }

  private selectLang(lang: Lang): void {
    setLang(lang);
    const langs: Lang[] = ['fr', 'en'];
    this.langButtons.forEach((btn, i) => this.refreshButton(btn, t(`params.lang.${langs[i]}`), getLang() === langs[i]));
    this.lastLang = ''; // force la re-traduction du HUD au prochain rendu
  }

  /**
   * Choisit le contrôle puis démarre la partie. En webcam, si la caméra est
   * refusée/absente ou le modèle ne charge pas, on retombe sur la souris avec
   * un message court à l'écran.
   */
  private async startWithControl(mode: ControlMode): Promise<void> {
    if (this.starting || this.phase !== 'start') return;
    this.starting = true;
    try {
      if (mode === 'webcam') {
        this.showToast(t('toast.webcamStarting'), 4000, PALETTE.textDim);
        try {
          this.webcam = await WebcamController.create();
          this.webcam.attachVignette();
          this.setControlMode('webcam');
          this.showToast(t('toast.webcamActive'), 2200, '#61FFD2');
        } catch (err) {
          this.webcam = null;
          this.setControlMode('mouse');
          const why = err instanceof Error ? err.message : 'unknown error';
          this.showToast(t('toast.webcamFallback', { why }), 3500, PALETTE.danger);
        }
      } else {
        this.setControlMode('mouse');
      }
      this.startGame();
    } finally {
      this.starting = false;
    }
  }

  private setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    const ctrl = mode === 'webcam' ? t('hud.control.webcam') : t('hud.control.mouse');
    const md = this.gameMode === 'free' ? t('hud.mode.free') : t('hud.mode.circular');
    this.hudControl.setText(`${ctrl} · ${md}`);
  }

  /** Message court en haut de l'arène, qui s'estompe (ex. fallback webcam → souris). */
  private showToast(text: string, duration: number, color: string): void {
    this.toast?.destroy();
    this.toast = this.add
      .text(R, 64, text, {
        fontFamily: FONTS.hud,
        fontSize: '15px',
        fontStyle: '700',
        color,
        backgroundColor: 'rgba(5, 8, 17, 0.8)',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5);
    this.tweens.add({
      targets: this.toast,
      alpha: 0,
      delay: duration,
      duration: 500,
      onComplete: () => {
        this.toast?.destroy();
        this.toast = undefined;
      },
    });
  }

  private showGameOverScreen(): void {
    const newRecord = this.state.score >= this.best && this.state.score > 0;
    const dim = this.add.graphics().fillStyle(0x050811, 0.6).fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
    const title = this.add
      .text(R, 296, t('over.title'), { fontFamily: FONTS.title, fontSize: '52px', color: PALETTE.danger })
      .setOrigin(0.5);
    const items: Phaser.GameObjects.GameObject[] = [dim, title];
    let y = 360;
    if (newRecord) {
      items.push(
        this.add
          .text(R, y, t('over.newRecord'), { fontFamily: FONTS.title, fontSize: '16px', color: '#61FFD2' })
          .setOrigin(0.5),
      );
      y += 34;
    }
    items.push(
      this.add
        .text(
          R,
          y,
          t('over.scoreLine', { score: this.state.score, s: this.state.elapsed.toFixed(1) }),
          {
            fontFamily: FONTS.hud,
            fontSize: '19px',
            color: PALETTE.text,
          },
        )
        .setOrigin(0.5),
    );
    y += 30;
    items.push(
      this.add
        .text(R, y, t('over.record', { best: this.best }), {
          fontFamily: FONTS.hud,
          fontSize: '15px',
          color: PALETTE.textDim,
        })
        .setOrigin(0.5),
    );
    items.push(this.makeButton(t('over.replay'), 492, () => this.startGame()));
    this.overScreen = this.add.container(0, 0, items).setAlpha(0);
    this.tweens.add({ targets: this.overScreen, alpha: 1, duration: 350 });
  }

  // ── Cycle de jeu ─────────────────────────────────────────────────────────

  private startGame(): void {
    for (const screen of [this.startScreen, this.overScreen]) {
      if (screen) this.fadeOutScreen(screen);
    }
    this.startScreen = undefined;
    this.overScreen = undefined;
    for (const img of this.projectiles.values()) img.destroy();
    this.projectiles.clear();
    this.prevThreat.clear();
    this.prevLives = BALANCE.coreLives;
    this.trailHistory = [];
    this.paddleFlash = 0;
    this.accumulator = 0;
    this.state = createInitialState(this.seed++, this.gameMode, this.level);
    this.lastLives = -1; // force le HUD à repeindre les pastilles de vies
    // Le noyau reprend son aspect normal après une destruction.
    this.coreGroup.setAlpha(1).setScale(1);
    this.coreGlow.setTint(PALETTE.core).setAlpha(0.5).setScale(0.55);
    this.cameras.main.resetFX();
    this.phase = 'playing';
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000; // clamp : jamais de rattrapage en rafale
    this.ambient(time);

    if (this.phase === 'playing') {
      this.simulate(dt);
      this.detectEvents();
    }

    const alpha = Phaser.Math.Clamp(this.accumulator / DT, 0, 1);
    this.renderGame(alpha, dt);
    this.renderHud();
  }

  /** Avance la simulation à pas fixe, en mémorisant l'état du pas précédent. */
  private simulate(dt: number): void {
    this.accumulator += dt;
    const steps = Math.min(Math.floor(this.accumulator / DT), MAX_STEPS_PER_FRAME);
    if (steps <= 0) return;
    this.accumulator -= steps * DT;
    let remaining = steps;
    while (remaining-- > 0 && !this.state.gameOver) {
      this.snapshot();
      // Contrôle actif : webcam si disponible, sinon souris (fallback inclus).
      // La webcam dispatche elle-même selon le mode ; la souris adapte sa
      // commande (angle en circulaire, cible 2D en bouclier libre) et suit
      // pointerWorld (fenêtre entière, pas seulement le canvas).
      const pointer = this.pointerWorld;
      const cmd: Command =
        this.controlMode === 'webcam' && this.webcam
          ? this.webcam.getCommand(this.state)
          : this.state.mode === 'free'
            ? freeMouseCommand(this.state, pointer)
            : mouseCommand(this.state, pointer);
      step(this.state, cmd, DT);
    }
  }

  private snapshot(): void {
    this.prevAngle = this.state.paddle.angle;
    this.prevShield = { x: this.state.shield.pos.x, y: this.state.shield.pos.y };
    this.prevPos.clear();
    for (const p of this.state.projectiles) {
      this.prevPos.set(p.id, { x: p.pos.x, y: p.pos.y });
    }
  }

  /**
   * Effets déclenchés par des changements *observés* de l'état moteur.
   * Aucun effet en retour n'écrit dans la simulation.
   */
  private detectEvents(): void {
    for (const p of this.state.projectiles) {
      const now = isThreat(this.state, p.id);
      const prev = this.prevThreat.get(p.id);
      if (prev === true && now === false) this.onIntercept(p.pos.x, p.pos.y);
      this.prevThreat.set(p.id, now);
    }
    if (this.state.lives < this.prevLives) this.onDamage();
    this.prevLives = this.state.lives;
    if (this.state.gameOver && this.phase === 'playing') this.onGameOver();
  }

  /** Le noyau vient de perdre une vie : flash, secousse, particules, « -1 ». */
  private onDamage(): void {
    const { x, y } = this.state.core.pos;
    playHit();
    this.cameras.main.shake(120, 0.004);

    // Flash rouge du noyau, puis retour au cyan.
    this.coreGlow.setTint(PALETTE.threat).setAlpha(0.85);
    this.time.delayedCall(260, () => {
      if (this.phase !== 'gameover') this.coreGlow.setTint(PALETTE.core).setAlpha(0.5);
    });

    // Éclat de particules rouges à l'impact.
    const burst = this.add.particles(x, y, 'particle', {
      speed: { min: 80, max: 260 },
      lifespan: 480,
      scale: { start: 1.2, end: 0 },
      quantity: 16,
      tint: PALETTE.threat,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    burst.explode(16, x, y);
    this.time.delayedCall(750, () => burst.destroy());

    // Texte flottant « -1 ».
    const minus = this.add
      .text(x, y - CORE_RADIUS - 10, '-1', { fontFamily: FONTS.hud, fontSize: '18px', color: PALETTE.danger, fontStyle: '700' })
      .setOrigin(0.5);
    this.tweens.add({
      targets: minus,
      y: minus.y - 30,
      alpha: 0,
      duration: 600,
      ease: 'Cubic.easeOut',
      onComplete: () => minus.destroy(),
    });
  }

  // ── Effets ───────────────────────────────────────────────────────────────

  private onIntercept(x: number, y: number): void {
    this.paddleFlash = 1;

    // Onde de choc circulaire.
    const shock = this.add.image(x, y, 'shock').setTint(PALETTE.reflected).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: shock,
      scale: { from: 0.15, to: 1.4 },
      alpha: { from: 0.9, to: 0 },
      duration: 320,
      ease: 'Cubic.easeOut',
      onComplete: () => shock.destroy(),
    });

    // Émission de particules.
    const burst = this.add.particles(x, y, 'particle', {
      speed: { min: 60, max: 220 },
      lifespan: 420,
      scale: { start: 1.1, end: 0 },
      quantity: 14,
      tint: PALETTE.reflected,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    burst.explode(14, x, y);
    this.time.delayedCall(700, () => burst.destroy());

    // Texte flottant « +1 ».
    const plus = this.add
      .text(x, y - 14, '+1', { fontFamily: FONTS.hud, fontSize: '18px', color: '#61FFD2', fontStyle: '700' })
      .setOrigin(0.5);
    this.tweens.add({
      targets: plus,
      y: y - 46,
      alpha: 0,
      duration: 550,
      ease: 'Cubic.easeOut',
      onComplete: () => plus.destroy(),
    });

    // Pulsation du score.
    this.tweens.add({
      targets: this.hudScore,
      scale: { from: 1.35, to: 1 },
      duration: 160,
      ease: 'Quad.easeOut',
    });
    playBounce();
  }

  private onGameOver(): void {
    this.phase = 'gameover';
    const { x, y } = this.state.core.pos;
    playExplosion();
    this.cameras.main.shake(240, 0.009);

    // Explosion énergétique du noyau.
    const boom = this.add.particles(x, y, 'particle', {
      speed: { min: 120, max: 420 },
      lifespan: 900,
      scale: { start: 1.6, end: 0 },
      quantity: 40,
      tint: [PALETTE.core, 0xffffff, PALETTE.reflected],
      blendMode:Phaser.BlendModes.ADD,
      emitting: false,
    });
    boom.explode(40, x, y);
    this.time.delayedCall(1200, () => boom.destroy());

    // Effondrement du noyau.
    this.tweens.add({ targets: this.coreGlow, alpha: 0, scale: 1.1, duration: 500, ease: 'Quad.easeIn' });
    this.tweens.add({ targets: this.coreGroup, alpha: 0.15, scale: 0.4, duration: 600, ease: 'Cubic.easeIn' });

    // Meilleur score — stockage UI uniquement, hors moteur.
    if (this.state.score > this.best) {
      this.best = this.state.score;
      this.hudBest.setText(String(this.best));
      try {
        localStorage.setItem(BEST_KEY, String(this.best));
      } catch {
        /* stockage indisponible : sans conséquence */
      }
    }

    // Transition animée vers l'écran Game Over.
    this.time.delayedCall(750, () => this.showGameOverScreen());
  }

  // ── Rendu (lecture seule de l'état, interpolée) ────────────────────────────

  /** Animations d'ambiance, hors simulation. */
  private ambient(time: number): void {
    const t = time / 1000;
    this.coreOrb.setScale(0.16 * (1 + Math.sin(t * 2.2) * 0.06));   // pulsation douce
    this.coreGlow.setScale(0.55 * (1 + Math.sin(t * 1.6) * 0.08)); // halo
    this.coreRingA.rotation = t * 0.6;                             // anneaux
    this.coreRingB.rotation = -t * 0.4;
    // Invulnérabilité : clignotement lent du noyau, lisible sans masquer les projectiles.
    if (this.phase === 'playing' && this.state.invulnerable > 0) {
      this.coreGroup.setAlpha(0.45 + 0.4 * (0.5 + 0.5 * Math.sin(t * 14)));
    } else if (this.phase === 'playing') {
      this.coreGroup.setAlpha(1);
    }
  }

  private renderGame(alpha: number, dt: number): void {
    // Angle interpolé : le moteur ne normalise jamais l'angle, il est
    // continu — aucune discontinuité possible autour de ±π.
    const angle = Phaser.Math.Linear(this.prevAngle, this.state.paddle.angle, alpha);
    const { arcLength } = this.state.paddle;
    const free = this.state.mode === 'free';
    // Bouclier libre : position interpolée, arc autour du noyau passant par le
    // bouclier (géométrie cohérente avec le segment de collision du moteur).
    const sx = Phaser.Math.Linear(this.prevShield.x, this.state.shield.pos.x, alpha);
    const sy = Phaser.Math.Linear(this.prevShield.y, this.state.shield.pos.y, alpha);
    const shieldRadius = free ? Math.hypot(sx - R, sy - R) : PADDLE_DISTANCE;
    const shieldAngle = free ? Math.atan2(sy - R, sx - R) : angle;
    const halfArc = free
      ? Math.asin(Math.min(1, BALANCE.freeShield.halfLength / Math.max(shieldRadius, 1)))
      : arcLength / 2;
    this.trailGfx.clear();

    // Traînée du bouclier pendant les déplacements rapides (mode circulaire).
    const speed = Math.abs(angle - this.lastAngle) / Math.max(dt, 1 / 240);
    this.lastAngle = angle;
    this.trailHistory.unshift(angle);
    if (this.trailHistory.length > 7) this.trailHistory.pop();
    const trailStrength = Phaser.Math.Clamp((speed - 2) / 6, 0, 1);
    if (trailStrength > 0.02 && this.phase === 'playing' && !free) {
      this.trailHistory.slice(1).forEach((a, i) => {
        const fade = (1 - (i + 1) / 7) * trailStrength;
        this.trailGfx.lineStyle(9, PALETTE.core, 0.28 * fade);
        this.trailGfx.beginPath();
        this.trailGfx.arc(R, R, PADDLE_DISTANCE, a - arcLength / 2, a + arcLength / 2, false);
        this.trailGfx.strokePath();
      });
    }

    // Bouclier : couches de glow, arc principal, centre lumineux, bouts ronds.
    this.paddleFlash = Math.max(0, this.paddleFlash - dt * 3.5);
    const flash = this.paddleFlash;
    this.paddleGfx.clear();
    if (this.phase !== 'gameover') {
      const shield = (width: number, color: number, alpha: number) => {
        this.paddleGfx.lineStyle(width, color, alpha);
        this.paddleGfx.beginPath();
        this.paddleGfx.arc(R, R, shieldRadius, shieldAngle - halfArc, shieldAngle + halfArc, false);
        this.paddleGfx.strokePath();
      };
      shield(26, PALETTE.core, 0.1 + 0.18 * flash);
      shield(15, PALETTE.core, 0.28 + 0.3 * flash);
      shield(8, PALETTE.core, 0.95);
      shield(3, 0xffffff, 0.85 + 0.15 * flash);
      for (const dir of [-1, 1]) {
        const a = shieldAngle + dir * halfArc;
        this.paddleGfx.fillStyle(PALETTE.core, 0.95);
        this.paddleGfx.fillCircle(R + Math.cos(a) * shieldRadius, R + Math.sin(a) * shieldRadius, 4.5);
      }
      // Centre du bouclier libre (repère visuel du point contrôlé).
      if (free) {
        this.paddleGfx.fillStyle(0xffffff, 0.9);
        this.paddleGfx.fillCircle(sx, sy, 3);
      }
    }

    // Projectiles énergétiques : orbes interpolés, teinte menace/renvoyé,
    // traînées orientées selon la vitesse.
    const alive = new Set<number>();
    for (const p of this.state.projectiles) {
      alive.add(p.id);
      const prev = this.prevPos.get(p.id);
      const px = prev ? Phaser.Math.Linear(prev.x, p.pos.x, alpha) : p.pos.x;
      const py = prev ? Phaser.Math.Linear(prev.y, p.pos.y, alpha) : p.pos.y;
      const threat = isThreat(this.state, p.id);
      const color = threat ? PALETTE.threat : PALETTE.reflected;
      const vlen = Math.hypot(p.vel.x, p.vel.y) || 1;
      const ux = p.vel.x / vlen;
      const uy = p.vel.y / vlen;
      this.trailGfx.lineStyle(4, color, 0.35);
      this.trailGfx.lineBetween(px - ux * 6, py - uy * 6, px - ux * 30, py - uy * 30);
      this.trailGfx.lineStyle(2, color, 0.2);
      this.trailGfx.lineBetween(px - ux * 30, py - uy * 30, px - ux * 52, py - uy * 52);

      let orb = this.projectiles.get(p.id);
      if (!orb) {
        orb = this.add
          .image(px, py, 'orb')
          .setScale((p.radius * 2.6) / 64)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.projectiles.set(p.id, orb);
      }
      orb.setPosition(px, py).setTint(color);
    }
    for (const [id, img] of this.projectiles) {
      if (!alive.has(id)) {
        img.destroy();
        this.projectiles.delete(id);
      }
    }
  }

  /** HUD mis à jour uniquement quand les valeurs changent (pas de re-rendu). */
  private renderHud(): void {
    // Changement de langue (depuis les paramètres) : re-traduire les libellés.
    const lang = getLang();
    if (lang !== this.lastLang) {
      this.lastLang = lang;
      this.lastScoreText = '';
      this.lastTimeText = '';
      this.lastLevelText = '';
      this.hudScoreLabel.setText(t('hud.score'));
      this.hudBestLabel.setText(t('hud.record'));
      this.setControlMode(this.controlMode);
    }
    const scoreText = String(this.state.score);
    if (scoreText !== this.lastScoreText) {
      this.hudScore.setText(scoreText);
      this.lastScoreText = scoreText;
    }
    const timeText = t('hud.time', { s: this.state.elapsed.toFixed(1) });
    if (timeText !== this.lastTimeText) {
      this.hudTime.setText(timeText);
      this.lastTimeText = timeText;
    }
    const level = `${t('hud.level', { n: this.level })} · ${t('hud.wave', { n: 1 + Math.floor(this.state.elapsed / 20) })}`;
    if (level !== this.lastLevelText) {
      this.hudLevel.setText(level);
      this.lastLevelText = level;
    }
    if (this.state.lives !== this.lastLives) {
      this.lastLives = this.state.lives;
      this.lifeDots.forEach((dot, i) => {
        const alive = i < this.state.lives;
        dot.setAlpha(alive ? 0.9 : 0.12).setScale(alive ? 0.65 : 0.45);
      });
    }
  }

  private loadBest(): void {
    try {
      this.best = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    } catch {
      this.best = 0;
    }
  }
}
