import { GameState, Projectile, WORLD_SIZE, PROJECTILE_RADIUS } from './types';
import { makeRng } from './rng';
import { BALANCE, clampLevel, DEFAULT_LEVEL } from './balance';

/**
 * Difficulté progressive, pilotée par BALANCE.difficulty, modulée par le
 * niveau choisi au départ (BALANCE.levels) :
 * - vitesse : (baseSpeed + speedRamp × temps) × speedMult, plafonnée à maxSpeed ;
 * - spawn : l'intervalle passe linéairement de baseSpawnInterval × spawnMult
 *   à minSpawnInterval × spawnMult sur spawnRampTime secondes.
 */
export function difficulty(elapsed: number, level: number = DEFAULT_LEVEL): { speed: number; spawnInterval: number } {
  const d = BALANCE.difficulty;
  const lv = BALANCE.levels[clampLevel(level) - 1];
  const speed = Math.min(d.maxSpeed, (d.baseSpeed + elapsed * d.speedRamp) * lv.speedMult);
  const ramp = Math.min(1, elapsed / d.spawnRampTime);
  const base = d.baseSpawnInterval * lv.spawnMult;
  const floor = d.minSpawnInterval * lv.spawnMult;
  const spawnInterval = base - (base - floor) * ramp;
  return { speed, spawnInterval };
}

/** Délai de grâce avant le premier projectile, modulé par le niveau. */
export function gracePeriod(level: number = DEFAULT_LEVEL): number {
  return BALANCE.difficulty.gracePeriod + BALANCE.levels[clampLevel(level) - 1].graceBonus;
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
  const speed = difficulty(state.elapsed, state.level).speed;

  return {
    id: state.nextId,
    pos: { x, y },
    vel: { x: (dx / len) * speed, y: (dy / len) * speed },
    radius: PROJECTILE_RADIUS,
  };
}
