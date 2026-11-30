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
  PowerupType,
  BALANCE,
  WORLD_SIZE,
  CORE_RADIUS,
  PADDLE_DISTANCE,
  clampLevel,
  gracePeriod,
} from '../engine';
import { mouseCommand, freeMouseCommand } from '../controls/mouse';
import { KeyboardController, getKeyLayout, setKeyLayout, KeyLayout } from '../controls/keyboard';
import { WebcamController } from '../controls/webcam';
import { buildTextures } from './textures';
import { PALETTE, FONTS } from './palette';
import { initAudio, isSoundEnabled, setSoundEnabled, playBounce, playExplosion, playHit, playUiClick, playPowerup } from './audio';
import { t, getLang, setLang, Lang } from './i18n';

const DT = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;
const BEST_KEY = 'deflect.best';

/** Couleur d'affichage par type de powerup. */
const POWERUP_COLORS: Record<PowerupType, number> = {
  shield: PALETTE.powerShield,
  nova: PALETTE.powerNova,
  slow: PALETTE.powerSlow,
};

/** Durée d'effet affichée dans le toast, par type de powerup. */
function powerupDuration(type: PowerupType): number {
  const p = BALANCE.powerups;
  return type === 'shield' ? p.shieldDuration : type === 'nova' ? p.novaDuration : p.slowDuration;
}

type Phase = 'start' | 'settings' | 'playing' | 'paused' | 'gameover';
type ControlMode = 'mouse' | 'webcam' | 'keyboard';

/** Un projectile menace-t-il le noyau (s'en rapproche) ? Purement visuel. */
function isThreat(state: GameState, id: number): boolean {
  const p = state.projectiles.find((x) => x.id === id);
  if (!p) return false;
  const dx = state.core.pos.x - p.pos.x;
  const dy = state.core.pos.y - p.pos.y;
  return p.vel.x * dx + p.vel.y * dy > 0;
}

export class DeflectScene extends Phaser.Scene {
  // ── Monde courant (plein écran, rectangulaire) ───────────────────────────
  private W = WORLD_SIZE;
  private H = WORLD_SIZE;
  /** Centre du monde en x (mis à jour à chaque changement de taille). */
  private get CX(): number {
    return this.W / 2;
  }
  /** Centre du monde en y — ne PAS confondre avec CX sur un écran non carré. */
  private get CY(): number {
    return this.H / 2;
  }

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
  /** Points de vie à l'intérieur du noyau : un point par vie restante. */
  private coreDots: Phaser.GameObjects.Image[] = [];
  private paddleGfx!: Phaser.GameObjects.Graphics;
  private trailGfx!: Phaser.GameObjects.Graphics;
  private projectiles = new Map<number, Phaser.GameObjects.Image>();
  /** Vues des powerups posés dans l'arène (id moteur → image). */
  private powerupViews = new Map<number, Phaser.GameObjects.Image>();
  /** Dernières positions connues des powerups (pour l'effet de récolte). */
  private prevPowerups = new Map<number, { x: number; y: number; type: PowerupType }>();
  private prevShieldUntil = 0;
  private prevNovaUntil = 0;
  private prevSlowUntil = 0;
  /** Voile affiché pendant le ralentissement (powerup 'slow'). */
  private slowOverlay?: Phaser.GameObjects.Rectangle;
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
  /** Timer des powerups (haut centre) : prochain spawn, ou effet actif restant. */
  private hudPowerupTimer!: Phaser.GameObjects.Text;
  private hudPowerupIcon!: Phaser.GameObjects.Image;
  private lastPowerupText = '';
  private lastPowerupColor = '';
  private startScreen?: Phaser.GameObjects.Container;
  private settingsScreen?: Phaser.GameObjects.Container;
  private overScreen?: Phaser.GameObjects.Container;
  private levelButtons: Phaser.GameObjects.Container[] = [];
  private langButtons: Phaser.GameObjects.Container[] = [];
  private lastScoreText = '';
  private lastLang = '';
  private lastLives = -1;
  private best = 0;

  // ── Fond plein écran ─────────────────────────────────────────────────────
  private bgRect!: Phaser.GameObjects.Rectangle;
  private bgGlow!: Phaser.GameObjects.Image;
  private bgStars!: Phaser.GameObjects.Image;
  private gridImg!: Phaser.GameObjects.Image;
  private ringsImg!: Phaser.GameObjects.Image;
  private pauseScreen?: Phaser.GameObjects.Container;
  private soundButtons: Phaser.GameObjects.Container[] = [];

  // ── Contrôles (souris / webcam) ──────────────────────────────────────────
  private controlMode: ControlMode = 'mouse';
  private defaultControl: ControlMode = 'mouse';
  private webcam: WebcamController | null = null;
  /** Contrôle clavier (flèches ou ZQSD selon le paramètre) : anneaux + rotation. */
  private keyboard = new KeyboardController();
  private keysButtons: Phaser.GameObjects.Container[] = [];
  private starting = false;
  private toast?: Phaser.GameObjects.Text;
  /**
   * Dernière position de la souris en coordonnées jeu, suivie sur toute la
   * fenêtre (window) et pas seulement sur le canvas carré : toute la zone
   * d'écran reste jouable, même dans les bandes autour du canvas (Scale.FIT).
   */
  private pointerWorld = { x: 0, y: 0 };

  constructor() {
    super('deflect');
  }

  /** Monde d'une nouvelle partie = taille courante de la fenêtre (plein écran). */
  private currentWorld(): { width: number; height: number } {
    return { width: this.scale.gameSize.width, height: this.scale.gameSize.height };
  }

  create(): void {
    // ?control=webcam|keyboard présélectionne le contrôle par défaut.
    const controlParam = new URLSearchParams(window.location.search).get('control');
    if (controlParam === 'webcam' || controlParam === 'keyboard') {
      this.defaultControl = controlParam;
    }
    // ?mode=free présélectionne le mode « Bouclier libre ».
    if (new URLSearchParams(window.location.search).get('mode') === 'free') {
      this.gameMode = 'free';
    }
    this.loadBest();
    // Le monde affiché = la fenêtre entière (Scale.RESIZE, canvas plein écran).
    this.state = createInitialState(this.seed++, this.gameMode, this.level, this.currentWorld());
    this.W = this.state.world.width;
    this.H = this.state.world.height;
    buildTextures(this, this.scale.gameSize.width, this.scale.gameSize.height); // fonds écran
    buildTextures(this, this.W, this.H); // arène
    this.buildArena();
    this.buildCore();
    this.paddleGfx = this.add.graphics();
    this.trailGfx = this.add.graphics();
    this.buildHud();
    this.showStartScreen();

    // Clic n'importe où : initialise l'audio (politique d'autoplay),
    // espace : démarrage rapide avec le contrôle par défaut,
    // Échap / P : pause pendant la partie.
    this.input.on('pointerdown', () => initAudio());
    this.input.keyboard?.on('keydown-SPACE', () => {
      if (this.phase === 'start') void this.startWithControl(this.defaultControl);
    });
    this.input.keyboard?.on('keydown-ESC', () => this.togglePause());
    this.input.keyboard?.on('keydown-P', () => this.togglePause());
    // Contrôle clavier : on suit toutes les touches (le contrôleur filtre selon
    // le mode actif et la disposition choisie dans les paramètres).
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.repeat) return; // un appui maintenu ne re-change pas d'anneau
      this.keyboard.keyDown(e.code);
    });
    this.input.keyboard?.on('keyup', (e: KeyboardEvent) => this.keyboard.keyUp(e.code));
    // Souris suivie sur toute la fenêtre : jouable partout, pas seulement sur
    // une zone carrée.
    window.addEventListener('pointermove', (e) => {
      this.pointerWorld = this.toGameCoords(e.clientX, e.clientY);
    });
    this.scale.on('resize', () => this.onResize());
  }

  /** Convertit une position client (fenêtre) en coordonnées jeu du monde courant. */
  private toGameCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.game.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (this.W / rect.width),
      y: (clientY - rect.top) * (this.H / rect.height),
    };
  }

  /**
   * Redimensionnement de la fenêtre : les fonds couvrent toujours tout
   * l'écran ; en cours de partie, la caméra couvre le monde (zoom + centrage) ;
   * au menu, le monde reprend la taille de la fenêtre et l'écran est recréé.
   */
  private onResize(): void {
    if (!this.bgRect) return; // scène pas encore prête (resize au boot)
    const gs = this.scale.gameSize;
    this.layoutBackground();
    if (this.phase === 'playing' || this.phase === 'paused') {
      const z = Math.max(gs.width / this.W, gs.height / this.H);
      this.cameras.main.setZoom(z);
      this.cameras.main.centerOn(this.W / 2, this.H / 2);
      if (this.phase === 'playing') this.pauseGame();
      return;
    }
    this.W = gs.width;
    this.H = gs.height;
    this.cameras.main.setZoom(1);
    this.cameras.main.centerOn(this.W / 2, this.H / 2);
    this.state = createInitialState(this.seed, this.gameMode, this.level, { width: gs.width, height: gs.height });
    this.relayoutArena();
    if (this.phase === 'start' && this.startScreen) {
      this.startScreen.destroy();
      this.startScreen = undefined;
      this.showStartScreen();
    } else if (this.phase === 'settings' && this.settingsScreen) {
      this.settingsScreen.destroy();
      this.settingsScreen = undefined;
      this.showSettingsScreen();
    } else if (this.phase === 'gameover' && this.overScreen) {
      this.overScreen.destroy();
      this.overScreen = undefined;
      this.showGameOverScreen();
    }
  }

  // ── Construction des couches visuelles ───────────────────────────────────

  private buildArena(): void {
    // Fonds plein écran (taille fenêtre) + arène (taille du monde courant).
    const gs = this.scale.gameSize;
    this.bgRect = this.add.rectangle(this.W / 2, this.H / 2, gs.width, gs.height, 0x050811).setDepth(-10);
    this.bgGlow = this.add
      .image(this.W / 2, this.H / 2, `bg-glow@${gs.width}x${gs.height}`)
      .setDepth(-9)
      .setDisplaySize(gs.width, gs.height);
    this.bgStars = this.add
      .image(this.W / 2, this.H / 2, `starfield@${gs.width}x${gs.height}`)
      .setAlpha(0.9)
      .setDepth(-8)
      .setDisplaySize(gs.width * 1.15, gs.height * 1.15);
    this.gridImg = this.add.image(this.W / 2, this.H / 2, `grid@${this.W}x${this.H}`).setDepth(-7);
    this.ringsImg = this.add.image(this.W / 2, this.H / 2, `rings@${this.W}x${this.H}`).setDepth(-7);
    // Léger mouvement parallaxe du champ d'étoiles.
    this.tweens.add({
      targets: this.bgStars,
      x: this.W / 2 - 10,
      y: this.H / 2 - 6,
      duration: 9000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Les couches de fond couvrent toute la fenêtre (canvas plein écran). */
  private layoutBackground(): void {
    const gs = this.scale.gameSize;
    this.bgRect.setPosition(this.W / 2, this.H / 2).setSize(gs.width, gs.height);
    this.bgGlow.setPosition(this.W / 2, this.H / 2).setDisplaySize(gs.width, gs.height);
    this.bgStars.setDisplaySize(gs.width * 1.15, gs.height * 1.15);
  }

  /**
   * Repositionne l'arène (grille, anneaux, noyau) sur le monde courant et
   * recalcule HUD + fonds + caméra. Appelé à chaque nouvelle partie.
   */
  private relayoutArena(): void {
    const { width: ww, height: wh } = this.state.world;
    this.W = ww;
    this.H = wh;
    if (!this.textures.exists(`rings@${ww}x${wh}`)) buildTextures(this, ww, wh);
    this.gridImg.setTexture(`grid@${ww}x${wh}`).setPosition(ww / 2, wh / 2);
    this.ringsImg.setTexture(`rings@${ww}x${wh}`).setPosition(ww / 2, wh / 2);
    for (const [img, radius] of [
      [this.coreRingA, 52],
      [this.coreRingB, 66],
    ] as const) {
      const key = `core-ring-${radius}@${ww}x${wh}`;
      if (!this.textures.exists(key)) {
        const g = this.make.graphics({ x: 0, y: 0 }, false);
        g.lineStyle(3, PALETTE.core, 1);
        g.beginPath();
        g.arc(ww / 2, wh / 2, radius, 0, (Math.PI * 4) / 3, false);
        g.strokePath();
        g.lineStyle(2, PALETTE.core, 0.7);
        g.beginPath();
        g.arc(ww / 2, wh / 2, radius - 6, Math.PI, (Math.PI * 7) / 3, false);
        g.strokePath();
        g.generateTexture(key, ww, wh);
        g.destroy();
      }
      img.setTexture(key).setPosition(ww / 2, wh / 2);
    }
    this.coreGroup.setPosition(ww / 2, wh / 2);
    this.coreGlow.setPosition(ww / 2, wh / 2);
    this.layoutHud();
    this.layoutBackground();
    this.cameras.main.setZoom(1);
    this.cameras.main.centerOn(ww / 2, wh / 2);
  }

  private buildCore(): void {
    const ring = (radius: number, alpha: number): Phaser.GameObjects.Image => {
      const key = `core-ring-${radius}@${this.W}x${this.H}`;
      if (!this.textures.exists(key)) {
        const g = this.make.graphics({ x: 0, y: 0 }, false);
        g.lineStyle(3, PALETTE.core, 1);
        g.beginPath();
        g.arc(this.CX, this.CY, radius, 0, (Math.PI * 4) / 3, false);
        g.strokePath();
        g.lineStyle(2, PALETTE.core, 0.7);
        g.beginPath();
        g.arc(this.CX, this.CY, radius - 6, Math.PI, (Math.PI * 7) / 3, false);
        g.strokePath();
        g.generateTexture(key, this.W, this.H);
        g.destroy();
      }
      return this.add.image(this.CX, this.CY, key).setAlpha(alpha);
    };
    this.coreRingA = ring(52, 0.5);
    this.coreRingB = ring(66, 0.3);

    // Sphère énergétique : halo large + orbe cyan + centre blanc.
    this.coreGlow = this.add.image(this.CX, this.CY, 'glow').setScale(0.55).setTint(PALETTE.core).setAlpha(0.5);
    this.coreGroup = this.add.container(this.CX, this.CY);
    this.coreOrb = this.add.image(0, 0, 'glow').setScale(0.16).setTint(PALETTE.core);
    this.coreGroup.add([this.coreOrb, this.add.image(0, 0, 'glow').setScale(0.07)]);

    // Points de vie à l'intérieur du noyau : un point par vie restante, en
    // rotation lente autour du centre. Le HUD n'affiche plus les vies :
    // c'est le noyau lui-même qui les montre (state.lives → points visibles).
    this.coreDots = Array.from({ length: BALANCE.coreLives }, () =>
      this.add.image(0, 0, 'particle').setScale(0.8).setTint(PALETTE.core).setAlpha(0.95),
    );
    this.coreGroup.add(this.coreDots);
    const orbitRadius = CORE_RADIUS * 0.55;
    this.tweens.addCounter({
      from: 0,
      to: Math.PI * 2,
      duration: 3200,
      repeat: -1,
      onUpdate: (tw) => {
        const a = tw.getValue() ?? 0;
        this.coreDots.forEach((dot, i) => {
          const base = (i * Math.PI * 2) / this.coreDots.length;
          dot.setPosition(Math.cos(base + a) * orbitRadius, Math.sin(base + a) * orbitRadius);
        });
      },
    });
  }

  private buildHud(): void {
    const hudStyle = (size: number, color: string) => ({
      fontFamily: FONTS.hud,
      fontSize: `${size}px`,
      color,
      fontStyle: '700',
    });
    // HUD minimal en jeu : score à gauche, record à droite. Les vies ne sont
    // plus des pastilles de HUD : ce sont les points à l'intérieur du noyau.
    this.hudScoreLabel = this.add.text(0, 0, t('hud.score'), hudStyle(12, PALETTE.textDim)).setAlpha(0.85);
    this.hudScore = this.add.text(0, 0, '0', hudStyle(26, PALETTE.text));
    this.hudBestLabel = this.add.text(0, 0, t('hud.record'), hudStyle(12, PALETTE.textDim)).setOrigin(1, 0).setAlpha(0.85);
    this.hudBest = this.add.text(0, 0, String(this.best), hudStyle(26, PALETTE.text)).setOrigin(1, 0);
    // Timer des powerups, centré en haut : compte à rebours du prochain spawn,
    // remplacé par le temps restant de l'effet actif (avec son icône).
    this.hudPowerupTimer = this.add.text(0, 0, '', hudStyle(13, PALETTE.textDim)).setOrigin(0.5).setAlpha(0.9);
    this.hudPowerupIcon = this.add.image(0, 0, 'pu-shield').setScale(0.55).setVisible(false);
    this.layoutHud();
  }

  /** Positionne le HUD en fractions du monde (s'adapte à toute taille d'écran). */
  private layoutHud(): void {
    const m = Math.max(16, Math.min(this.W, this.H) * 0.03); // marge ~24 px sur 800
    this.hudScoreLabel.setPosition(m, this.H * 0.0225);
    this.hudScore.setPosition(m, this.H * 0.04);
    this.hudBestLabel.setPosition(this.W - m, this.H * 0.0225);
    this.hudBest.setPosition(this.W - m, this.H * 0.04);
    this.hudPowerupTimer.setPosition(this.W / 2, this.H * 0.045);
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
   * Largeur d'un bouton pour un libellé — règle UNIQUE utilisée partout
   * (makeButton, refreshButton, layoutToggleRow) : la taille suit le texte,
   * jamais l'inverse. min 180 px (boutons principaux) / 120 px (toggles).
   */
  private btnWidth(label: string, fontSize: number): number {
    const min = fontSize > 18 ? 180 : 120;
    return Math.max(min, Math.ceil(this.measureLabel(label, fontSize)) + 64);
  }

  /**
   * Empile verticalement des éléments de hauteurs connues, centré dans
   * [top, bottom], avec un gap compressé sur les petits écrans : les boutons
   * ne se chevauchent plus jamais, quelle que soit la taille de la fenêtre.
   * Retourne le y (centre) de chaque élément.
   */
  private stackY(heights: number[], top: number, bottom: number, gapMax: number): number[] {
    const n = heights.length;
    const sumH = heights.reduce((a, b) => a + b, 0);
    const avail = Math.max(0, bottom - top - sumH);
    const gap = n > 1 ? Math.max(4, Math.min(gapMax, avail / (n - 1))) : 0;
    const total = sumH + gap * (n - 1);
    let y = top + Math.max(0, (bottom - top - total) / 2) + heights[0] / 2;
    const ys: number[] = [y];
    for (let i = 1; i < n; i++) {
      y += heights[i - 1] / 2 + gap + heights[i] / 2;
      ys.push(y);
    }
    return ys;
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
    const w = this.btnWidth(label, fontSize);
    const btnBg = this.add.image(2, 2, this.btnTexture(w, h, active));
    const txt = this.add
      .text(0, 0, label, {
        fontFamily: FONTS.title,
        fontSize: `${fontSize}px`,
        color: active ? '#050811' : PALETTE.text,
      })
      .setOrigin(0.5);
    const container = this.add.container(opts.x ?? this.CX, y, [btnBg, txt]);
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
    const w = this.btnWidth(label, fontSize);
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
    // Layout empilé adaptatif : centré verticalement, gap compressé sur les
    // petits écrans — les boutons ne se chevauchent jamais, quelle que soit
    // la taille de la fenêtre (plein écran rectangulaire).
    const H = this.H;
    const ys = this.stackY(
      [78, 24, 22, 20, 18, 44, 54, 54, 54, 20, 54, 54], // title, sub, lives, hint, label, niveaux, playMouse, playWebcam, playKeyboard, modeInfo, mode, settings
      H * 0.05,
      H * 0.95,
      Math.max(8, H * 0.02),
    );
    const [yTitle, ySub, yLives, yHint, yLevelLabel, yLevels, yMouse, yWebcam, yKeyboard, yModeInfo, yMode, ySettings] = ys;
    const dim = this.add.graphics().fillStyle(0x050811, 0.45).fillRect(0, 0, this.W, this.H);
    const title = this.add
      .text(this.CX, yTitle, 'D E F L E C T', { fontFamily: FONTS.title, fontSize: '64px', color: PALETTE.text })
      .setOrigin(0.5);
    const sub = this.add
      .text(this.CX, ySub, t('start.sub'), {
        fontFamily: FONTS.hud,
        fontSize: '17px',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);
    const livesInfo = this.add
      .text(this.CX, yLives, t('start.lives'), {
        fontFamily: FONTS.hud,
        fontSize: '15px',
        color: PALETTE.danger,
      })
      .setOrigin(0.5);
    const hintText =
      this.defaultControl === 'webcam'
        ? t('start.hintWebcam')
        : this.defaultControl === 'keyboard'
          ? t('start.hintKeyboard')
          : t('start.hintMouse');
    const hint = this.add
      .text(this.CX, yHint, hintText, {
        fontFamily: FONTS.hud,
        fontSize: '14px',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);

    // Choix du niveau de difficulté (1..N) — appliqué par le moteur.
    const levelLabel = this.add
      .text(this.CX, yLevelLabel, t('start.levelLabel'), {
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
      yLevels,
      (n) => this.selectLevel(n),
      this.levelButtons,
      (n) => this.level === n,
    );

    const btnMouse = this.makeButton(t('start.playMouse'), yMouse, () => void this.startWithControl('mouse'));
    const btnWebcam = this.makeButton(t('start.playWebcam'), yWebcam, () => void this.startWithControl('webcam'));
    const btnKeyboard = this.makeButton(t('start.playKeyboard'), yKeyboard, () => void this.startWithControl('keyboard'));

    // Sélecteur de mode (décision D1) : circulaire par défaut, libre au choix.
    const modeInfo = this.add
      .text(this.CX, yModeInfo, '', { fontFamily: FONTS.hud, fontSize: '14px', color: PALETTE.textDim })
      .setOrigin(0.5);
    const modeLabel = () =>
      this.gameMode === 'free' ? t('start.modeLabel.free') : t('start.modeLabel.circular');
    const btnMode = this.makeButton(modeLabel(), yMode, () => {
      this.gameMode = this.gameMode === 'free' ? 'circular' : 'free';
      this.refreshButton(btnMode, modeLabel(), false);
      modeInfo.setText(
        this.gameMode === 'free' ? t('start.modeInfo.free') : t('start.modeInfo.circular'),
      );
    });
    modeInfo.setText(
      this.gameMode === 'free' ? t('start.modeInfo.free') : t('start.modeInfo.circular'),
    );

    const btnSettings = this.makeButton(t('start.settings'), ySettings, () => this.showSettingsScreen());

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
        btnKeyboard,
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
    const widths = labels.map((l) => this.btnWidth(l, fontSize));
    const gap = 20;
    const total = widths.reduce((a, b) => a + b, 0) + gap * (values.length - 1);
    let x = this.CX - total / 2;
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
    if (this.phase !== 'start' && this.phase !== 'settings') return;
    this.phase = 'settings';
    if (this.startScreen) {
      this.fadeOutScreen(this.startScreen);
      this.startScreen = undefined;
    }
    const H = this.H;
    const ys = this.stackY([48, 20, 44, 20, 44, 20, 44, 54], H * 0.08, H * 0.92, Math.max(8, H * 0.03));
    const [yTitle, yLangLabel, yLangs, ySoundLabel, ySound, yKeysLabel, yKeys, yBack] = ys;
    const dim = this.add.graphics().fillStyle(0x050811, 0.55).fillRect(0, 0, this.W, this.H);
    const title = this.add
      .text(this.CX, yTitle, t('params.title'), { fontFamily: FONTS.title, fontSize: '40px', color: PALETTE.text })
      .setOrigin(0.5);
    const langLabel = this.add
      .text(this.CX, yLangLabel, t('params.language'), {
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
      yLangs,
      (l) => this.selectLang(l),
      this.langButtons,
      (l) => getLang() === l,
    );
    // Choix du son (effets sonores activables/désactivables).
    const soundLabel = this.add
      .text(this.CX, ySoundLabel, t('params.sound'), {
        fontFamily: FONTS.hud,
        fontSize: '14px',
        fontStyle: '700',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);
    this.soundButtons = [];
    this.layoutToggleRow(
      [true, false],
      (on) => t(on ? 'params.on' : 'params.off'),
      ySound,
      (on) => this.selectSound(on),
      this.soundButtons,
      (on) => isSoundEnabled() === on,
    );
    // Disposition du contrôle clavier : flèches ou ZQSD (Z/S = haut/bas).
    const keysLabel = this.add
      .text(this.CX, yKeysLabel, t('params.keys'), {
        fontFamily: FONTS.hud,
        fontSize: '14px',
        fontStyle: '700',
        color: PALETTE.textDim,
      })
      .setOrigin(0.5);
    this.keysButtons = [];
    const layouts: KeyLayout[] = ['arrows', 'zqsd'];
    this.layoutToggleRow(
      layouts,
      (l) => t(`params.keys.${l}`),
      yKeys,
      (l) => this.selectKeyLayout(l),
      this.keysButtons,
      (l) => getKeyLayout() === l,
    );
    const btnBack = this.makeButton(t('params.back'), yBack, () => {
      if (this.settingsScreen) {
        this.fadeOutScreen(this.settingsScreen);
        this.settingsScreen = undefined;
      }
      this.showStartScreen();
    });
    this.settingsScreen = this.add
      .container(0, 0, [
        dim,
        title,
        langLabel,
        ...this.langButtons,
        soundLabel,
        ...this.soundButtons,
        keysLabel,
        ...this.keysButtons,
        btnBack,
      ])
      .setAlpha(0);
    this.tweens.add({ targets: this.settingsScreen, alpha: 1, duration: 300 });
  }

  private selectLang(lang: Lang): void {
    setLang(lang);
    const langs: Lang[] = ['fr', 'en'];
    this.langButtons.forEach((btn, i) => this.refreshButton(btn, t(`params.lang.${langs[i]}`), getLang() === langs[i]));
    this.lastLang = ''; // force la re-traduction du HUD au prochain rendu
  }

  private selectSound(on: boolean): void {
    setSoundEnabled(on);
    this.soundButtons.forEach((btn, i) =>
      this.refreshButton(btn, t(i === 0 ? 'params.on' : 'params.off'), isSoundEnabled() === (i === 0)),
    );
  }

  /** Choisit la disposition clavier (flèches / ZQSD), persistée. */
  private selectKeyLayout(l: KeyLayout): void {
    setKeyLayout(l);
    this.keyboard.setLayout(l);
    const layouts: KeyLayout[] = ['arrows', 'zqsd'];
    this.keysButtons.forEach((btn, i) =>
      this.refreshButton(btn, t(`params.keys.${layouts[i]}`), getKeyLayout() === layouts[i]),
    );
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
      } else if (mode === 'keyboard') {
        this.setControlMode('keyboard');
        this.keyboard.setLayout(getKeyLayout());
        this.keyboard.releaseAll();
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
  }

  /** Message court en haut de l'arène, qui s'estompe (ex. fallback webcam → souris). */
  private showToast(text: string, duration: number, color: string): void {
    this.toast?.destroy();
    this.toast = this.add
      .text(this.CX, 64, text, {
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
    const H = this.H;
    // Layout empilé adaptatif (title, [record], score, record, boutons).
    const heights = [62];
    if (newRecord) heights.push(22);
    heights.push(27, 21, 54);
    const ys = this.stackY(heights, H * 0.08, H * 0.92, Math.max(8, H * 0.03));
    let yi = 0;
    const yTitle = ys[yi++];
    const dim = this.add.graphics().fillStyle(0x050811, 0.6).fillRect(0, 0, this.W, this.H);
    const title = this.add
      .text(this.CX, yTitle, t('over.title'), { fontFamily: FONTS.title, fontSize: '52px', color: PALETTE.danger })
      .setOrigin(0.5);
    const items: Phaser.GameObjects.GameObject[] = [dim, title];
    if (newRecord) {
      items.push(
        this.add
          .text(this.CX, ys[yi++], t('over.newRecord'), { fontFamily: FONTS.title, fontSize: '16px', color: '#61FFD2' })
          .setOrigin(0.5),
      );
    }
    const yScore = ys[yi++];
    items.push(
      this.add
        .text(
          this.CX,
          yScore,
          t('over.scoreLine', { score: this.state.score, s: this.state.elapsed.toFixed(1) }),
          {
            fontFamily: FONTS.hud,
            fontSize: '19px',
            color: PALETTE.text,
          },
        )
        .setOrigin(0.5),
    );
    items.push(
      this.add
        .text(this.CX, ys[yi++], t('over.record', { best: this.best }), {
          fontFamily: FONTS.hud,
          fontSize: '15px',
          color: PALETTE.textDim,
        })
        .setOrigin(0.5),
    );
    // Deux boutons côte à côte : REJOUER et retour au MENU initial.
    const labels = [t('over.replay'), t('over.menu')];
    const ws = labels.map((l) => this.btnWidth(l, 20));
    const gap = 24;
    const total = ws[0] + gap + ws[1];
    const yBtn = ys[yi++];
    items.push(this.makeButton(labels[0], yBtn, () => this.startGame(), { x: this.W / 2 - total / 2 + ws[0] / 2 }));
    items.push(this.makeButton(labels[1], yBtn, () => this.goToMenu(), { x: this.W / 2 + total / 2 - ws[1] / 2 }));
    this.overScreen = this.add.container(0, 0, items).setAlpha(0);
    this.tweens.add({ targets: this.overScreen, alpha: 1, duration: 350 });
  }

  /** Retour au menu initial (depuis l'écran de fin ou la pause). */
  private goToMenu(): void {
    for (const screen of [this.pauseScreen, this.overScreen]) {
      if (screen) this.fadeOutScreen(screen);
    }
    this.pauseScreen = undefined;
    this.overScreen = undefined;
    const gs = this.scale.gameSize;
    this.W = gs.width;
    this.H = gs.height;
    this.cameras.main.setZoom(1);
    this.cameras.main.centerOn(this.W / 2, this.H / 2);
    this.state = createInitialState(this.seed++, this.gameMode, this.level, { width: gs.width, height: gs.height });
    this.relayoutArena();
    this.showStartScreen();
  }

  // ── Pause ─────────────────────────────────────────────────────────────────

  private togglePause(): void {
    if (this.phase === 'playing') this.pauseGame();
    else if (this.phase === 'paused') this.resumeGame();
  }

  private pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.accumulator = 0; // la sim ne rattrape pas le temps de pause
    const H = this.H;
    const [yTitle, yHint, yResume, yMenu] = this.stackY(
      [62, 21, 54, 54],
      H * 0.08,
      H * 0.92,
      Math.max(8, H * 0.03),
    );
    const dim = this.add.graphics().fillStyle(0x050811, 0.55).fillRect(0, 0, this.W, this.H);
    const title = this.add
      .text(this.CX, yTitle, t('pause.title'), { fontFamily: FONTS.title, fontSize: '52px', color: PALETTE.text })
      .setOrigin(0.5);
    const hint = this.add
      .text(this.CX, yHint, t('pause.hint'), { fontFamily: FONTS.hud, fontSize: '15px', color: PALETTE.textDim })
      .setOrigin(0.5);
    const btnResume = this.makeButton(t('pause.resume'), yResume, () => this.resumeGame());
    const btnMenu = this.makeButton(t('pause.menu'), yMenu, () => this.goToMenu());
    this.pauseScreen = this.add.container(0, 0, [dim, title, hint, btnResume, btnMenu]).setAlpha(0);
    this.tweens.add({ targets: this.pauseScreen, alpha: 1, duration: 200 });
  }

  private resumeGame(): void {
    if (this.phase !== 'paused') return;
    if (this.pauseScreen) {
      this.fadeOutScreen(this.pauseScreen);
      this.pauseScreen = undefined;
    }
    this.accumulator = 0; // pas de rattrapage en rafale après la pause
    this.phase = 'playing';
  }

  // ── Cycle de jeu ─────────────────────────────────────────────────────────

  private startGame(): void {
    for (const screen of [this.startScreen, this.overScreen, this.pauseScreen]) {
      if (screen) this.fadeOutScreen(screen);
    }
    this.startScreen = undefined;
    this.overScreen = undefined;
    this.pauseScreen = undefined;
    for (const img of this.projectiles.values()) img.destroy();
    this.projectiles.clear();
    for (const img of this.powerupViews.values()) {
      this.tweens.killTweensOf(img);
      img.destroy();
    }
    this.powerupViews.clear();
    this.prevPowerups.clear();
    this.prevShieldUntil = 0;
    this.prevNovaUntil = 0;
    this.prevSlowUntil = 0;
    this.slowOverlay?.setVisible(false);
    this.prevThreat.clear();
    this.prevLives = BALANCE.coreLives;
    this.trailHistory = [];
    this.paddleFlash = 0;
    this.accumulator = 0;
    // Nouvelle partie dans le monde = taille courante de la fenêtre (plein écran).
    this.state = createInitialState(this.seed++, this.gameMode, this.level, this.currentWorld());
    this.relayoutArena();
    this.keyboard.releaseAll(); // cibles clavier réinitialisées à chaque partie
    this.lastLives = -1; // force le re-sync des points de vie dans le noyau
    // Le noyau reprend son aspect normal après une destruction.
    this.coreGroup.setAlpha(1).setScale(1);
    this.coreGlow.setTint(PALETTE.core).setAlpha(0.5).setScale(0.55);
    this.cameras.main.resetFX();
    this.phase = 'playing';
  }

  update(time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000; // clamp : jamais de rattrapage en rafale
    if (this.phase === 'paused') {
      // Pause : la simulation et le rendu du jeu sont figés.
      this.renderHud();
      return;
    }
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
          : this.controlMode === 'keyboard'
            ? this.keyboard.getCommand(this.state, DT)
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
    // Powerups : une disparition + une activation d'effet = récolte ; sinon
    // le powerup a simplement expiré.
    const alivePowerups = new Set(this.state.powerups.map((p) => p.id));
    let collectedAt: { x: number; y: number; type: PowerupType } | null = null;
    for (const [id, info] of this.prevPowerups) {
      if (!alivePowerups.has(id)) collectedAt = info;
    }
    if (this.state.shieldUntil > this.prevShieldUntil) this.onPowerupActivated('shield', collectedAt);
    if (this.state.novaUntil > this.prevNovaUntil) this.onPowerupActivated('nova', collectedAt);
    if (this.state.slowUntil > this.prevSlowUntil) this.onPowerupActivated('slow', collectedAt);
    this.prevShieldUntil = this.state.shieldUntil;
    this.prevNovaUntil = this.state.novaUntil;
    this.prevSlowUntil = this.state.slowUntil;
    this.prevPowerups.clear();
    for (const p of this.state.powerups) this.prevPowerups.set(p.id, { x: p.pos.x, y: p.pos.y, type: p.type });
    if (this.state.gameOver && this.phase === 'playing') this.onGameOver();
  }

  /** Un powerup vient d'être récolté : toast, son, éclat à sa position. */
  private onPowerupActivated(type: PowerupType, at: { x: number; y: number } | null): void {
    const color = POWERUP_COLORS[type];
    playPowerup();
    this.showToast(
      t(`powerup.${type}`, { s: powerupDuration(type) }),
      1800,
      `#${color.toString(16).padStart(6, '0')}`,
    );
    const pos = at ?? this.state.core.pos;
    const shock = this.add.image(pos.x, pos.y, 'shock').setTint(color).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: shock,
      scale: { from: 0.2, to: 1.8 },
      alpha: { from: 0.9, to: 0 },
      duration: 400,
      ease: 'Cubic.easeOut',
      onComplete: () => shock.destroy(),
    });
    const burst = this.add.particles(pos.x, pos.y, 'particle', {
      speed: { min: 60, max: 240 },
      lifespan: 500,
      scale: { start: 1.2, end: 0 },
      quantity: 18,
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    burst.explode(18, pos.x, pos.y);
    this.time.delayedCall(800, () => burst.destroy());
    if (type === 'nova') this.cameras.main.flash(180, 255, 110, 242);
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
    // La vie perdue est montrée par la disparition d'un point dans le noyau
    // (renderHud), pas par un texte flottant.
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
    // En mode circulaire, la raquette peut changer d'anneau (distance au
    // noyau variable en contrôle clavier) : le rayon suit l'état du moteur.
    const shieldRadius = free ? Math.hypot(sx - this.CX, sy - this.CY) : this.state.paddle.distance;
    const shieldAngle = free ? Math.atan2(sy - this.CY, sx - this.CX) : angle;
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
        this.trailGfx.arc(this.CX, this.CY, this.state.paddle.distance, a - arcLength / 2, a + arcLength / 2, false);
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
        this.paddleGfx.arc(this.CX, this.CY, shieldRadius, shieldAngle - halfArc, shieldAngle + halfArc, false);
        this.paddleGfx.strokePath();
      };
      shield(26, PALETTE.core, 0.1 + 0.18 * flash);
      shield(15, PALETTE.core, 0.28 + 0.3 * flash);
      shield(8, PALETTE.core, 0.95);
      shield(3, 0xffffff, 0.85 + 0.15 * flash);
      for (const dir of [-1, 1]) {
        const a = shieldAngle + dir * halfArc;
        this.paddleGfx.fillStyle(PALETTE.core, 0.95);
        this.paddleGfx.fillCircle(this.CX + Math.cos(a) * shieldRadius, this.CY + Math.sin(a) * shieldRadius, 4.5);
      }
      // Centre du bouclier libre (repère visuel du point contrôlé).
      if (free) {
        this.paddleGfx.fillStyle(0xffffff, 0.9);
        this.paddleGfx.fillCircle(sx, sy, 3);
      }
    }

    // Anneau de protection du noyau (powerup 'shield') : cercle pulsant
    // autour du noyau tant que l'effet est actif.
    if (this.phase !== 'gameover' && this.state.elapsed < this.state.shieldUntil) {
      const pulse = 0.6 + 0.4 * Math.sin(this.time.now / 120);
      this.paddleGfx.lineStyle(10, PALETTE.powerShield, 0.18 * pulse);
      this.paddleGfx.beginPath();
      this.paddleGfx.arc(this.CX, this.CY, CORE_RADIUS + 10, 0, Math.PI * 2, false);
      this.paddleGfx.strokePath();
      this.paddleGfx.lineStyle(3, PALETTE.powerShield, 0.85 * pulse);
      this.paddleGfx.beginPath();
      this.paddleGfx.arc(this.CX, this.CY, CORE_RADIUS + 10, 0, Math.PI * 2, false);
      this.paddleGfx.strokePath();
    }

    // Voile vert très léger pendant le ralentissement (powerup 'slow').
    const slowActive = this.phase !== 'gameover' && this.state.elapsed < this.state.slowUntil;
    if (slowActive) {
      if (!this.slowOverlay) {
        this.slowOverlay = this.add.rectangle(this.CX, this.CY, this.W, this.H, PALETTE.powerSlow, 0).setDepth(-6);
      }
      this.slowOverlay
        .setPosition(this.CX, this.CY)
        .setSize(this.W, this.H)
        .setVisible(true)
        .setAlpha(0.05 + 0.02 * Math.sin(this.time.now / 200));
    } else if (this.slowOverlay) {
      this.slowOverlay.setVisible(false);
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

    // Powerups posés dans l'arène : icône teintée par type, rotation lente,
    // pulsation, et clignotement pendant les 3 dernières secondes de vie.
    const alivePowerups = new Set<number>();
    for (const pu of this.state.powerups) {
      alivePowerups.add(pu.id);
      let img = this.powerupViews.get(pu.id);
      if (!img) {
        img = this.add
          .image(pu.pos.x, pu.pos.y, `pu-${pu.type}`)
          .setTint(POWERUP_COLORS[pu.type])
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: img,
          scale: { from: 0.85, to: 1.15 },
          duration: 700,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
        this.powerupViews.set(pu.id, img);
      }
      img.setPosition(pu.pos.x, pu.pos.y);
      img.angle += dt * 50;
      const remaining = pu.expiresAt - this.state.elapsed;
      img.setAlpha(remaining < 3 ? 0.35 + 0.65 * Math.abs(Math.sin(this.time.now / 90)) : 1);
    }
    for (const [id, img] of this.powerupViews) {
      if (!alivePowerups.has(id)) {
        this.tweens.killTweensOf(img);
        img.destroy();
        this.powerupViews.delete(id);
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
      this.lastPowerupText = '';
      this.hudScoreLabel.setText(t('hud.score'));
      this.hudBestLabel.setText(t('hud.record'));
    }
    const scoreText = String(this.state.score);
    if (scoreText !== this.lastScoreText) {
      this.hudScore.setText(scoreText);
      this.lastScoreText = scoreText;
    }
    // Timer des powerups : effet actif (temps restant, icône + couleur du
    // type), sinon compte à rebours jusqu'au prochain spawn (délai de grâce
    // compris tant que le timer moteur ne tourne pas encore).
    const e = this.state.elapsed;
    const effects: [PowerupType, number][] = [
      ['shield', this.state.shieldUntil],
      ['nova', this.state.novaUntil],
      ['slow', this.state.slowUntil],
    ];
    const active = effects.filter(([, until]) => until > e).sort((a, b) => b[1] - a[1])[0];
    let timerText: string;
    let timerColor: string;
    let icon: PowerupType | null = null;
    if (active) {
      timerText = `${(active[1] - e).toFixed(1)} s`;
      timerColor = `#${POWERUP_COLORS[active[0]].toString(16).padStart(6, '0')}`;
      icon = active[0];
    } else {
      const grace = gracePeriod(this.state.level);
      const nextIn = e < grace ? grace - e + this.state.powerupTimer : this.state.powerupTimer;
      timerText = t('hud.powerup', { s: Math.max(0, nextIn).toFixed(1) });
      timerColor = PALETTE.textDim;
    }
    if (timerText !== this.lastPowerupText || timerColor !== this.lastPowerupColor) {
      this.hudPowerupTimer.setText(timerText).setColor(timerColor);
      this.lastPowerupText = timerText;
      this.lastPowerupColor = timerColor;
    }
    if (icon) {
      this.hudPowerupIcon
        .setTexture(`pu-${icon}`)
        .setTint(POWERUP_COLORS[icon])
        .setVisible(true)
        .setPosition(this.hudPowerupTimer.x - this.hudPowerupTimer.width / 2 - 18, this.hudPowerupTimer.y);
    } else {
      this.hudPowerupIcon.setVisible(false);
    }
    // Vies = points à l'intérieur du noyau : à chaque projectile qui touche
    // le noyau (state.lives décrémenté par le moteur), un point disparaît.
    if (this.state.lives !== this.lastLives) {
      const lost = this.state.lives < this.lastLives ? this.lastLives - 1 : -1;
      this.lastLives = this.state.lives;
      this.coreDots.forEach((dot, i) => {
        if (i === lost) return; // animé ci-dessous
        this.tweens.killTweensOf(dot);
        dot.setVisible(i < this.state.lives);
        if (i < this.state.lives) dot.setAlpha(0.95).setScale(0.8);
      });
      const dot = lost >= 0 ? this.coreDots[lost] : undefined;
      if (dot) {
        dot.setVisible(true).setAlpha(0.95).setScale(0.8);
        this.tweens.add({
          targets: dot,
          scale: 0,
          alpha: 0,
          duration: 350,
          ease: 'Cubic.easeIn',
          onComplete: () => {
            // Nouvelle partie entre-temps : ne cache pas un point réapparu.
            if (this.coreDots.indexOf(dot) >= this.state.lives) dot.setVisible(false);
          },
        });
      }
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
