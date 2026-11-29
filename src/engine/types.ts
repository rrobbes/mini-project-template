// Types purs du moteur — aucune dépendance à Phaser ni à aucun rendu.

export interface Vec2 {
  x: number;
  y: number;
}

export interface Projectile {
  id: number;
  pos: Vec2;
  vel: Vec2;
  radius: number;
}

export interface Paddle {
  /** Angle sur l'arc autour du noyau, en radians. */
  angle: number;
  /** Longueur de l'arc (en radians) — taille de la raquette. */
  arcLength: number;
  /** Distance du noyau au centre de la raquette. */
  distance: number;
}

/** Modes de jeu : raquette circulaire ou bouclier libre en 2D. */
export type GameMode = 'circular' | 'free';

export interface WorldSize {
  width: number;
  height: number;
}

export interface GameState {
  /** Dimensions du monde (rectangulaire) — choisies à la création de la partie. */
  world: WorldSize;
  core: { pos: Vec2; radius: number };
  /** Mode de jeu — choisi à la création, immuable pendant la partie. */
  mode: GameMode;
  paddle: Paddle;
  /** Bouclier libre (mode 'free') : centre du segment, orienté vers le noyau. */
  shield: { pos: Vec2 };
  projectiles: Projectile[];
  score: number;
  /** Vies restantes du noyau (game over à 0). */
  lives: number;
  /** Invulnérabilité restante du noyau (secondes) — 0 = vulnérable. */
  invulnerable: number;
  /** Temps écoulé en secondes. */
  elapsed: number;
  /** Compte à rebours avant le prochain spawn (secondes). */
  spawnTimer: number;
  gameOver: boolean;
  /** Prochain id de projectile. */
  nextId: number;
  /** Seed du RNG pour le déterminisme. */
  seed: number;
  /** Niveau de difficulté choisi au départ (1..N, voir BALANCE.levels). */
  level: number;
}

/**
 * Commandes envoyées au moteur à chaque pas.
 * - mode 'circular' : `paddleAngle` (angle cible sur l'arc).
 * - mode 'free' : `shieldTarget` (position cible du bouclier en 2D).
 */
export interface Command {
  /** Position absolue de la raquette sur l'arc (radians), ou null = ne bouge pas. */
  paddleAngle?: number;
  /** Position cible du bouclier libre (coordonnées monde). */
  shieldTarget?: Vec2;
}

/** Monde par défaut (carré 800x800) — utilisé par la CLI et les tests. */
export const WORLD_SIZE = 800;
export const CORE_RADIUS = 30;
export const PADDLE_DISTANCE = 120;
export const PADDLE_ARC = Math.PI / 3; // 60 degrés
export const PROJECTILE_RADIUS = 8;
