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
} as const;
