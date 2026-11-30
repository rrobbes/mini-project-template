// Contrôle clavier : la raquette se déplace sur les anneaux visibles autour
// du noyau — gauche/droite = rotation (maintenue), haut/bas = changement
// d'anneau (appui discret). En mode libre, les mêmes touches déplacent la
// cible du bouclier en 2D.
// Module pur (aucune dépendance Phaser) : il reçoit des codes de touches
// (KeyboardEvent.code) et renvoie une Command. Deux dispositions au choix
// (paramètre persisté) : flèches ou ZQSD (Z/S = haut/bas sur AZERTY).
import { Command, GameState, BALANCE } from '../engine';

/** Dispositions de touches choisables dans les paramètres. */
export type KeyLayout = 'arrows' | 'zqsd';

/** Anneaux visibles dessinés autour du noyau (src/ui/textures.ts). */
export const RING_RADII = [120, 200, 280, 352];

const KEYMAPS: Record<KeyLayout, { left: string; right: string; up: string; down: string }> = {
  arrows: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' },
  zqsd: { left: 'KeyQ', right: 'KeyD', up: 'KeyZ', down: 'KeyS' },
};

const KEYS_KEY = 'deflect.keys';
let layout: KeyLayout | null = null;

/** Disposition active (persistée ; défaut : flèches). */
export function getKeyLayout(): KeyLayout {
  if (layout) return layout;
  try {
    const v = localStorage.getItem(KEYS_KEY);
    if (v === 'arrows' || v === 'zqsd') return v;
  } catch {
    /* stockage indisponible (tests Node) */
  }
  return 'arrows';
}

/** Change la disposition active et la persiste. */
export function setKeyLayout(l: KeyLayout): void {
  layout = l;
  try {
    localStorage.setItem(KEYS_KEY, l);
  } catch {
    /* stockage indisponible : la disposition reste en mémoire */
  }
}

/** Anneaux atteignables, bornés par les limites de la raquette. */
function rings(): number[] {
  return RING_RADII.filter((r) => r >= BALANCE.paddle.minDistance && r <= BALANCE.paddle.maxDistance);
}

/**
 * État du contrôle clavier : touches maintenues + cibles courantes.
 * - mode circulaire : `paddleAngle` tourne tant que gauche/droite est tenu ;
 *   `paddleDistance` saute d'anneau en anneau sur appui haut/bas.
 * - mode libre : `shieldTarget` se déplace en continu selon les touches tenues.
 */
export class KeyboardController {
  private held = new Set<string>();
  private targetAngle: number | null = null;
  private targetDistance: number | null = null;
  private shieldTarget: { x: number; y: number } | null = null;

  constructor(private currentLayout: KeyLayout = getKeyLayout()) {}

  setLayout(l: KeyLayout): void {
    this.currentLayout = l;
  }

  /**
   * Touche enfoncée. Retourne true si c'est un appui nouveau (pas un repeat) :
   * c'est ce nouvel appui qui change d'anneau (haut/bas).
   */
  keyDown(code: string): boolean {
    if (this.held.has(code)) return false;
    this.held.add(code);
    const map = KEYMAPS[this.currentLayout];
    if (code === map.up || code === map.down) this.stepRing(code === map.up ? 1 : -1);
    return true;
  }

  /** Touche relâchée. */
  keyUp(code: string): void {
    this.held.delete(code);
  }

  /** Tout relâcher (changement de partie / de mode). */
  releaseAll(): void {
    this.held.clear();
    this.targetAngle = null;
    this.targetDistance = null;
    this.shieldTarget = null;
  }

  /** Saute à l'anneau suivant (dir=1) ou précédent (dir=-1), borné. */
  private stepRing(dir: 1 | -1): void {
    const rs = rings();
    if (rs.length === 0) return;
    // Anneau le plus proche de la distance courante, puis voisin dans la direction.
    const base = this.targetDistance ?? rs[0];
    let idx = 0;
    let best = Infinity;
    rs.forEach((r, i) => {
      const d = Math.abs(r - base);
      if (d < best) {
        best = d;
        idx = i;
      }
    });
    const next = Math.max(0, Math.min(rs.length - 1, idx + dir));
    this.targetDistance = rs[next];
  }

  /** Commande courante pour le moteur, selon le mode de jeu. */
  getCommand(state: GameState, dt: number): Command {
    const map = KEYMAPS[this.currentLayout];
    if (state.mode === 'free') {
      // Bouclier libre : déplacement 2D continu de la cible.
      if (this.shieldTarget === null) this.shieldTarget = { ...state.shield.pos };
      const speed = BALANCE.freeShield.speed;
      if (this.held.has(map.left)) this.shieldTarget.x -= speed * dt;
      if (this.held.has(map.right)) this.shieldTarget.x += speed * dt;
      if (this.held.has(map.up)) this.shieldTarget.y -= speed * dt;
      if (this.held.has(map.down)) this.shieldTarget.y += speed * dt;
      return { shieldTarget: { ...this.shieldTarget } };
    }
    // Mode circulaire : rotation maintenue + distance d'anneau.
    if (this.targetAngle === null) this.targetAngle = state.paddle.angle;
    if (this.targetDistance === null) this.targetDistance = state.paddle.distance;
    if (this.held.has(map.left)) this.targetAngle -= BALANCE.keyboard.angleSpeed * dt;
    if (this.held.has(map.right)) this.targetAngle += BALANCE.keyboard.angleSpeed * dt;
    return { paddleAngle: this.targetAngle, paddleDistance: this.targetDistance };
  }
}
