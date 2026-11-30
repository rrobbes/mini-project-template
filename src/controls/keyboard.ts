// Touches d'anneau : en mode souris/webcam, le pointeur (ou la main) vise la
// raquette comme avant, et ↑/↓ (ou Z/S selon la disposition choisie dans les
// paramètres) font sauter la raquette d'un anneau visible à l'autre autour
// du noyau. Le reste du contrôle reste à la souris/webcam — pas de mode
// clavier dédié.
// Module pur (aucune dépendance Phaser) : il reçoit des codes de touches
// (KeyboardEvent.code). L'appelant filtre les repeats (e.repeat).
import { BALANCE, RING_RADII } from '../engine';

/** Dispositions de touches choisables dans les paramètres. */
export type KeyLayout = 'arrows' | 'zqsd';

/** Anneaux visibles autour du noyau — définis par le moteur, redessinés dans textures.ts. */
export { RING_RADII };

// NB : on compare sur `KeyboardEvent.key` (et non `code`) — `code` est physique
// (sur AZERTY, la touche libellée « Z » a code 'KeyW') tandis que `key` suit la
// disposition : 'z' sur AZERTY comme sur QWERTY. Les formes 'KeyZ' sont aussi
// acceptées (normalisées ci-dessous).
const KEYMAPS: Record<KeyLayout, { up: string; down: string }> = {
  arrows: { up: 'ArrowUp', down: 'ArrowDown' },
  zqsd: { up: 'z', down: 's' },
};

/** Normalise une touche : 'Z'/'KeyZ' → 'z', 'ArrowUp' inchangé. */
function normalizeKey(k: string): string {
  if (/^Key[A-Z]$/.test(k)) return k.slice(3).toLowerCase();
  return k.length === 1 ? k.toLowerCase() : k;
}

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
 * Touches d'anneau : ↑/↓ (ou Z/S) changent la distance cible de la raquette
 * d'un anneau visible à l'autre, autour du noyau. La visée (angle) reste
 * à la souris/webcam.
 */
export class RingKeysController {
  private target: number | null = null;

  constructor(private currentLayout: KeyLayout = getKeyLayout()) {}

  setLayout(l: KeyLayout): void {
    this.currentLayout = l;
  }

  /**
   * Touche enfoncée. Retourne true si c'est une touche d'anneau (haut/bas)
   * de la disposition active ; les autres touches sont ignorées (visée souris).
   */
  keyDown(code: string): boolean {
    const key = normalizeKey(code);
    const map = KEYMAPS[this.currentLayout];
    if (key === map.up) return this.stepRing(1);
    if (key === map.down) return this.stepRing(-1);
    return false;
  }

  /** Touche relâchée (rien à suivre : les anneaux changent par appui discret). */
  keyUp(_code: string): void {
    /* rien */
  }

  /** Réinitialise la cible (nouvelle partie). */
  releaseAll(): void {
    this.target = null;
  }

  /** Saute à l'anneau suivant (dir=1) ou précédent (dir=-1), borné. */
  private stepRing(dir: 1 | -1): boolean {
    const rs = rings();
    if (rs.length === 0) return false;
    const base = this.target ?? rs[0];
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
    this.target = rs[next];
    return true;
  }

  /**
   * Distance cible courante de la raquette, ou undefined tant qu'aucune
   * touche d'anneau n'a été pressée (le moteur garde alors sa distance).
   */
  getDistance(): number | undefined {
    return this.target ?? undefined;
  }
}
