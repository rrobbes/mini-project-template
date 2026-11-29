import { GameState, GameMode, WORLD_SIZE, CORE_RADIUS, PADDLE_DISTANCE, PADDLE_ARC } from './types';
import { BALANCE, clampLevel, DEFAULT_LEVEL } from './balance';

/** Crée l'état initial d'une partie (vies, invulnérabilité et niveau compris). */
export function createInitialState(seed: number = 1, mode: GameMode = 'circular', level: number = DEFAULT_LEVEL): GameState {
  const core = { pos: { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2 }, radius: CORE_RADIUS };
  return {
    worldSize: WORLD_SIZE,
    core,
    mode,
    paddle: { angle: 0, arcLength: PADDLE_ARC, distance: PADDLE_DISTANCE },
    // Bouclier libre : départ à droite du noyau, hors de la zone interdite.
    shield: { pos: { x: core.pos.x + PADDLE_DISTANCE, y: core.pos.y } },
    projectiles: [],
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
