import { GameState, Projectile, Paddle, Vec2 } from './types';
import { BALANCE } from './balance';

/** Tout corps rond testé contre raquette/bouclier/noyau (projectile, powerup). */
export interface Body {
  pos: Vec2;
  radius: number;
}

/** Convertit un angle de raquette en position du centre de l'arc sur le cercle. */
export function paddleCenter(state: GameState, paddle: Paddle) {
  const c = state.core.pos;
  return {
    x: c.x + Math.cos(paddle.angle) * paddle.distance,
    y: c.y + Math.sin(paddle.angle) * paddle.distance,
  };
}

/** Demi-longueur de corde de l'arc de la raquette. */
function paddleHalfChord(paddle: Paddle): number {
  return paddle.distance * Math.sin(paddle.arcLength / 2);
}

/**
 * Teste si un corps touche la raquette (approximation : distance segment-point).
 * Retourne true si rebond (projectile) ou collecte (powerup).
 */
export function hitPaddle(state: GameState, p: Body): boolean {
  const c = paddleCenter(state, state.paddle);
  const half = paddleHalfChord(state.paddle);
  // Axe tangentiel de l'arc (perpendiculaire au rayon)
  const tx = -Math.sin(state.paddle.angle);
  const ty = Math.cos(state.paddle.angle);
  // Projection du projectile sur cet axe, relative au centre de la raquette
  const rel = { x: p.pos.x - c.x, y: p.pos.y - c.y };
  const along = rel.x * tx + rel.y * ty;       // position le long de l'arc
  const perp = rel.x * Math.cos(state.paddle.angle) + rel.y * Math.sin(state.paddle.angle); // distance radiale
  return Math.abs(along) <= half && Math.abs(perp) <= p.radius + 4;
}

/** Teste si un corps touche le noyau. */
export function hitCore(state: GameState, p: Body): boolean {
  const dx = p.pos.x - state.core.pos.x;
  const dy = p.pos.y - state.core.pos.y;
  return Math.hypot(dx, dy) <= state.core.radius + p.radius;
}

/** Le projectile se dirige-t-il encore vers le noyau ? */
export function movingTowardCore(state: GameState, p: Projectile): boolean {
  const dx = state.core.pos.x - p.pos.x;
  const dy = state.core.pos.y - p.pos.y;
  return p.vel.x * dx + p.vel.y * dy > 0;
}

/**
 * Bouclier libre : segment perpendiculaire à l'axe noyau → bouclier
 * (le bouclier fait toujours face au noyau). Retourne ses extrémités.
 */
export function shieldSegment(state: GameState): { a: Vec2; b: Vec2 } {
  const { pos } = state.shield;
  const dx = pos.x - state.core.pos.x;
  const dy = pos.y - state.core.pos.y;
  const len = Math.hypot(dx, dy) || 1;
  const tx = -dy / len; // tangente à l'axe noyau → bouclier
  const ty = dx / len;
  const h = BALANCE.freeShield.halfLength;
  return { a: { x: pos.x - tx * h, y: pos.y - ty * h }, b: { x: pos.x + tx * h, y: pos.y + ty * h } };
}

/** Teste si un corps touche le bouclier libre (distance point-segment). */
export function hitShield(state: GameState, p: Body): boolean {
  const { a, b } = shieldSegment(state);
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby || 1;
  const t = Math.max(0, Math.min(1, ((p.pos.x - a.x) * abx + (p.pos.y - a.y) * aby) / lenSq));
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  return Math.hypot(p.pos.x - cx, p.pos.y - cy) <= p.radius + 4;
}

/** Rebond : inverse la composante radiale de la vélocité (rebond vers l'extérieur). */
export function reflect(state: GameState, p: Projectile): void {
  const dx = p.pos.x - state.core.pos.x;
  const dy = p.pos.y - state.core.pos.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dx / len, ny = dy / len;
  // Vitesse radiale (projetée sur la normale)
  const vRadial = p.vel.x * nx + p.vel.y * ny;
  p.vel.x -= 2 * vRadial * nx;
  p.vel.y -= 2 * vRadial * ny;
  // Légère accélération pour récompenser le renvoi
  p.vel.x *= 1.05;
  p.vel.y *= 1.05;
}
