// Paramètres d'équilibrage du jeu — regroupés ici pour être ajustés facilement
// après des essais réels. Le moteur reste déterministe : ces valeurs font
// partie des règles de simulation, pas du rendu.
export const BALANCE = {
  /** Vies du noyau en début de partie. */
  coreLives: 3,
  /** Invulnérabilité du noyau après un dégât (secondes). */
  invulnerability: 1.5,
  /** Bouclier libre (mode 'free') — voir `moveShield` dans step.ts. */
  freeShield: {
    /** Vitesse de déplacement maximale du bouclier (px/s). */
    speed: 1200,
    /** Distance minimale au noyau : interdit de camper sur le noyau (px). */
    minCoreDistance: 90,
    /** Demi-longueur du segment de collision du bouclier (px). */
    halfLength: 40,
    /** Marge contre les bords de l'arène (px). */
    arenaMargin: 16,
  },
  /** Courbe de difficulté — voir `difficulty()` dans spawner.ts. */
  difficulty: {
    /** Délai de grâce : aucun projectile pendant les premières secondes. */
    gracePeriod: 2,
    /** Vitesse initiale des projectiles (px/s). */
    baseSpeed: 70,
    /** Accélération de la vitesse (px/s par seconde écoulée). */
    speedRamp: 4,
    /** Vitesse plafond (px/s) — lisibilité garantie au-delà. */
    maxSpeed: 320,
    /** Intervalle de spawn initial (secondes). */
    baseSpawnInterval: 1.5,
    /** Intervalle de spawn plancher (secondes). */
    minSpawnInterval: 0.4,
    /** Durée de la rampe de fréquence : de l'intervalle initial au plancher (s). */
    spawnRampTime: 90,
  },
  /**
   * Powerups : posés dans l'arène à intervalle régulier, récoltés au contact
   * de la raquette (mode circulaire) ou du bouclier (mode libre).
   * - 'shield' : protège le noyau contre les impacts pendant shieldDuration ;
   * - 'nova'   : élimine tous les projectiles (et bloque les spawns) pendant novaDuration ;
   * - 'slow'   : multiplie la vitesse d'avancement des projectiles par slowFactor pendant slowDuration.
   */
  powerups: {
    /** Intervalle de spawn d'un powerup (secondes) — assez espacé pour ne pas saturer. */
    spawnInterval: 15,
    /** Nombre maximal de powerups posés en même temps dans l'arène. */
    maxActive: 2,
    /** Rayon d'un powerup (px) — aussi utilisé pour la collecte. */
    radius: 14,
    /** Durée de vie d'un powerup non récolté (secondes). */
    ttl: 15,
    /** Marge d'apparition : bords de l'arène et distance minimale au noyau (px). */
    margin: 90,
    /** Durée du bouclier de protection du noyau (secondes). */
    shieldDuration: 8,
    /** Durée de la nova (secondes). */
    novaDuration: 5,
    /** Durée du ralentissement (secondes). */
    slowDuration: 6,
    /** Facteur de vitesse des projectiles pendant le ralentissement. */
    slowFactor: 0.45,
  },
  /** Raquette (mode circulaire) : bornes de la distance au noyau. */
  paddle: {
    /** Distance minimale au noyau (px) — la raquette ne colle pas le noyau. */
    minDistance: 60,
    /** Distance maximale au noyau (px). */
    maxDistance: 360,
  },
  /** Contrôle clavier : vitesse de rotation de la raquette (rad/s). */
  keyboard: {
    /** Vitesse angulaire maintenue tant qu'une touche gauche/droite est tenue. */
    angleSpeed: 3.2,
  },
  /** Niveau choisi au départ par défaut (2 = normal). */
  defaultLevel: 2,
  /**
   * Niveaux de difficulté choisis à l'écran de départ (index 0 = niveau 1).
   * Multiplicateurs appliqués à la courbe de base : vitesse, intervalle de
   * spawn, et bonus/malus sur le délai de grâce.
   */
  levels: [
    { speedMult: 0.8, spawnMult: 1.4, graceBonus: 1.5 }, // 1 — facile
    { speedMult: 1, spawnMult: 1, graceBonus: 0 }, // 2 — normal
    { speedMult: 1.35, spawnMult: 0.7, graceBonus: -0.5 }, // 3 — difficile
  ] as const,
} as const;

/** Niveau par défaut (normal). */
export const DEFAULT_LEVEL = BALANCE.defaultLevel;

/** Ramène un niveau demandé dans [1, BALANCE.levels.length]. */
export function clampLevel(level: number): number {
  return Math.max(1, Math.min(BALANCE.levels.length, Math.round(level)));
}
