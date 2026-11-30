import { GameState, GameMode, WorldSize, WORLD_SIZE, CORE_RADIUS, PADDLE_DISTANCE, PADDLE_ARC } from './types';
import { BALANCE, clampLevel, DEFAULT_LEVEL } from './balance';

/**
 * Crée l'état initial d'une partie (vies, invulnérabilité et niveau compris).
 * Le monde est rectangulaire : par défaut le carré 800x800 (CLI, tests) ;
 * le navigateur passe la taille de la fenêtre pour jouer en plein écran.
 */
export function createInitialState(
  seed: number = 1,
  mode: GameMode = 'circular',
  level: number = DEFAULT_LEVEL,
  world: WorldSize = { width: WORLD_SIZE, height: WORLD_SIZE },
): GameState {
  const core = { pos: { x: world.width / 2, y: world.height / 2 }, radius: CORE_RADIUS };
  return {
    world,
    core,
    mode,
    paddle: { angle: 0, arcLength: PADDLE_ARC, distance: PADDLE_DISTANCE },
    // Bouclier libre : départ à droite du noyau, hors de la zone interdite.
    shield: { pos: { x: core.pos.x + PADDLE_DISTANCE, y: core.pos.y } },
    projectiles: [],
    powerups: [],
    powerupTimer: BALANCE.powerups.spawnInterval,
    nextPowerupId: 1,
    shieldUntil: 0,
    novaUntil: 0,
    slowUntil: 0,
    score: 0,
    lives: BALANCE.coreLives,
    invulnerable: 0,
    elapsed: 0,
    spawnTimer: 0, // premier projectile dès la fin du délai de grâce
    gameOver: false,
    nextId: 1,
    seed,
    level: clampLevel(level),
  };
}
