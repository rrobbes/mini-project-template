import { GameState, Projectile, WORLD_SIZE, PROJECTILE_RADIUS } from './types';
import { makeRng } from './rng';
import { BALANCE } from './balance';

/**
 * Difficulté progressive, pilotée par BALANCE.difficulty :
 * - vitesse : baseSpeed + speedRamp × temps, plafonnée à maxSpeed ;
 * - spawn : l'intervalle passe linéairement de baseSpawnInterval à
 *   minSpawnInterval sur spawnRampTime secondes — pas de saut brutal.
 */
export function difficulty(elapsed: number): { speed: number; spawnInterval: number } {
  const d = BALANCE.difficulty;
  const speed = Math.min(d.maxSpeed, d.baseSpeed + elapsed * d.speedRamp);
  const ramp = Math.min(1, elapsed / d.spawnRampTime);
  const spawnInterval = d.baseSpawnInterval - (d.baseSpawnInterval - d.minSpawnInterval) * ramp;
  return { speed, spawnInterval };
}

/** Fait apparaître un projectile depuis un bord vers le noyau. */
export function spawnProjectile(state: GameState, rng: () => number): Projectile {
  const { worldSize, core } = state;
  // Choisir un bord au hasard (0=haut, 1=droite, 2=bas, 3=gauche)
  const side = Math.floor(rng() * 4);
  let x: number, y: number;
  if (side === 0) { x = rng() * worldSize; y = -PROJECTILE_RADIUS; }
  else if (side === 1) { x = worldSize + PROJECTILE_RADIUS; y = rng() * worldSize; }
  else if (side === 2) { x = rng() * worldSize; y = worldSize + PROJECTILE_RADIUS; }
  else { x = -PROJECTILE_RADIUS; y = rng() * worldSize; }

  // Direction vers le noyau
  const dx = core.pos.x - x;
  const dy = core.pos.y - y;
  const len = Math.hypot(dx, dy);
  const speed = difficulty(state.elapsed).speed;

  return {
    id: state.nextId,
    pos: { x, y },
    vel: { x: (dx / len) * speed, y: (dy / len) * speed },
    radius: PROJECTILE_RADIUS,
  };
}
