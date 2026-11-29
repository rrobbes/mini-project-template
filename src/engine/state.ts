import { GameState, WORLD_SIZE, CORE_RADIUS, PADDLE_DISTANCE, PADDLE_ARC } from './types';
import { BALANCE } from './balance';

/** Crée l'état initial d'une partie (vies et invulnérabilité comprises). */
export function createInitialState(seed: number = 1): GameState {
  return {
    worldSize: WORLD_SIZE,
    core: { pos: { x: WORLD_SIZE / 2, y: WORLD_SIZE / 2 }, radius: CORE_RADIUS },
    paddle: { angle: 0, arcLength: PADDLE_ARC, distance: PADDLE_DISTANCE },
    projectiles: [],
    score: 0,
    lives: BALANCE.coreLives,
    invulnerable: 0,
    elapsed: 0,
    spawnTimer: 0, // premier projectile dès la fin du délai de grâce
    gameOver: false,
    nextId: 1,
    seed,
  };
}
