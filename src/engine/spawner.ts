import { GameState, Projectile, Powerup, PowerupType, PROJECTILE_RADIUS, RING_RADII } from './types';
import { makeRng } from './rng';
import { BALANCE, clampLevel, DEFAULT_LEVEL } from './balance';

/** Types de powerups possibles (tirage au sort à l'apparition). */
export const POWERUP_TYPES: PowerupType[] = ['shield', 'nova', 'slow'];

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
  const { world, core } = state;
  // Choisir un bord au hasard (0=haut, 1=droite, 2=bas, 3=gauche)
  const side = Math.floor(rng() * 4);
  let x: number, y: number;
  if (side === 0) { x = rng() * world.width; y = -PROJECTILE_RADIUS; }
  else if (side === 1) { x = world.width + PROJECTILE_RADIUS; y = rng() * world.height; }
  else if (side === 2) { x = rng() * world.width; y = world.height + PROJECTILE_RADIUS; }
  else { x = -PROJECTILE_RADIUS; y = rng() * world.height; }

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

/**
 * Fait apparaître un powerup dans l'arène, type tiré au sort, expiration =
 * ttl secondes plus tard. En mode circulaire, le powerup apparaît sur l'un
 * des anneaux visibles autour du noyau (pas seulement le premier) à un angle
 * aléatoire — récoltable en amenant la raquette sur cet anneau ; en mode
 * libre, n'importe où à au moins `margin` px du noyau et des bords.
 */
export function spawnPowerup(state: GameState, rng: () => number): Powerup {
  const { world, core } = state;
  const m = BALANCE.powerups.margin;
  let x: number;
  let y: number;
  if (state.mode === 'circular') {
    // Sur un anneau visible tiré au sort (borné par les limites de la raquette).
    const rs = RING_RADII.filter((r) => r >= BALANCE.paddle.minDistance && r <= BALANCE.paddle.maxDistance);
    const ring = rs[Math.floor(rng() * rs.length)];
    const a = rng() * Math.PI * 2;
    x = core.pos.x + Math.cos(a) * ring;
    y = core.pos.y + Math.sin(a) * ring;
  } else {
    x = world.width / 2;
    y = world.height / 2;
    for (let tries = 0; tries < 8; tries++) {
      x = m + rng() * Math.max(1, world.width - 2 * m);
      y = m + rng() * Math.max(1, world.height - 2 * m);
      if (Math.hypot(x - core.pos.x, y - core.pos.y) >= m) break;
    }
  }
  // Reste dans l'arène même sur un monde très petit.
  x = Math.max(m, Math.min(world.width - m, x));
  y = Math.max(m, Math.min(world.height - m, y));
  const type = POWERUP_TYPES[Math.floor(rng() * POWERUP_TYPES.length)];
  return {
    id: state.nextPowerupId,
    pos: { x, y },
    radius: BALANCE.powerups.radius,
    type,
    expiresAt: state.elapsed + BALANCE.powerups.ttl,
  };
}
