import { GameState, Command, Vec2 } from './types';
import { makeRng } from './rng';
import { spawnProjectile, spawnPowerup, difficulty, gracePeriod } from './spawner';
import { hitPaddle, hitCore, reflect, movingTowardCore, hitShield } from './collisions';
import { BALANCE } from './balance';

/**
 * Bouclier libre : cible autorisée — dans l'arène (avec marge) et hors de la
 * zone interdite autour du noyau (anti-camping).
 */
function clampShieldTarget(state: GameState, target: Vec2): Vec2 {
  const { arenaMargin, minCoreDistance } = BALANCE.freeShield;
  const m = arenaMargin + BALANCE.freeShield.halfLength;
  const x = Math.max(m, Math.min(state.world.width - m, target.x));
  const y = Math.max(m, Math.min(state.world.height - m, target.y));
  const dx = x - state.core.pos.x;
  const dy = y - state.core.pos.y;
  const dist = Math.hypot(dx, dy);
  if (dist < minCoreDistance) {
    const k = dist < 1e-9 ? 0 : minCoreDistance / dist;
    // Cible sur l'axe visé, à la distance minimale du noyau ; si la cible
    // tombe pile sur le noyau, on reste du côté opposé au bouclier actuel.
    if (dist < 1e-9) {
      const sx = state.shield.pos.x - state.core.pos.x;
      const sy = state.shield.pos.y - state.core.pos.y;
      const sl = Math.hypot(sx, sy) || 1;
      return { x: state.core.pos.x + (sx / sl) * minCoreDistance, y: state.core.pos.y + (sy / sl) * minCoreDistance };
    }
    return { x: state.core.pos.x + dx * k, y: state.core.pos.y + dy * k };
  }
  return { x, y };
}

/**
 * Bouclier libre : déplacement vers la cible à vitesse bornée. Si le pas
 * direct franchit la zone interdite autour du noyau, le bouclier glisse le
 * long de sa frontière, du côté qui rapproche angulairement de la cible —
 * jamais de camping sur le noyau, jamais de blocage non plus.
 */
function moveShield(state: GameState, target: Vec2, dt: number): void {
  const { speed, minCoreDistance, arenaMargin, halfLength } = BALANCE.freeShield;
  const t = clampShieldTarget(state, target);
  const pos = state.shield.pos;
  const core = state.core.pos;
  const dx = t.x - pos.x;
  const dy = t.y - pos.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-9) return;
  const maxStep = speed * dt;
  const step = Math.min(dist, maxStep);
  let nx = pos.x + (dx / dist) * step;
  let ny = pos.y + (dy / dist) * step;

  if (Math.hypot(nx - core.x, ny - core.y) < minCoreDistance) {
    // Glissement sur le cercle interdit, vers la cible.
    const r = Math.max(Math.hypot(pos.x - core.x, pos.y - core.y), minCoreDistance);
    const aPos = Math.atan2(pos.y - core.y, pos.x - core.x);
    const aT = Math.atan2(t.y - core.y, t.x - core.x);
    let dA = aT - aPos;
    while (dA > Math.PI) dA -= 2 * Math.PI;
    while (dA < -Math.PI) dA += 2 * Math.PI;
    const dir = dA >= 0 ? 1 : -1;
    const dAngle = (maxStep / r) * dir;
    nx = core.x + Math.cos(aPos + dAngle) * r;
    ny = core.y + Math.sin(aPos + dAngle) * r;
  }

  // Bornes de l'arène (marge + demi-longueur du bouclier).
  const m = arenaMargin + halfLength;
  pos.x = Math.max(m, Math.min(state.world.width - m, nx));
  pos.y = Math.max(m, Math.min(state.world.height - m, ny));
}

/** Avance la simulation d'un pas de dt secondes. Modifie l'état en place. */
export function step(state: GameState, cmd: Command, dt: number): void {
  if (state.gameOver) return;

  const rng = makeRng(state.seed + Math.floor(state.elapsed * 1000) + state.nextId);

  // 1. Contrôles : orientation instantanée de la raquette (mode circulaire)
  //    ou déplacement borné du bouclier (mode libre).
  if (state.mode === 'free') {
    if (cmd.shieldTarget !== undefined) moveShield(state, cmd.shieldTarget, dt);
  } else {
    if (cmd.paddleAngle !== undefined) {
      //    Le raccourci angulaire est conservé pour que l'angle brut reste
      //    continu (rendu/traînée) et que le déterminisme soit inchangé.
      let diff = cmd.paddleAngle - state.paddle.angle;
      // Raccourci angulaire (ex: passer de 350° à 10°)
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      state.paddle.angle += diff;
    }
    // Distance au noyau (contrôle clavier sur les anneaux visibles) :
    // instantanée, bornée entre minDistance et maxDistance.
    if (cmd.paddleDistance !== undefined) {
      state.paddle.distance = Math.max(
        BALANCE.paddle.minDistance,
        Math.min(BALANCE.paddle.maxDistance, cmd.paddleDistance),
      );
    }
  }

  // 2. Spawns : projectiles selon l'intervalle de difficulté, powerups à
  //    intervalle fixe. Délai de grâce : rien n'arrive pendant les premières
  //    secondes, le temps de comprendre le jeu et le contrôle. Le compte à
  //    rebours (plutôt qu'un modulo sur elapsed) garde un rythme régulier
  //    même quand l'intervalle diminue au fil du temps.
  //    Pendant une nova, aucun projectile n'apparaît (et les existants sont
  //    éliminés à la section 3).
  const novaActive = state.elapsed < state.novaUntil;
  if (state.elapsed >= gracePeriod(state.level)) {
    if (!novaActive) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const p = spawnProjectile(state, rng);
        state.projectiles.push(p);
        state.nextId++;
        state.spawnTimer += difficulty(state.elapsed, state.level).spawnInterval;
      }
    }
    state.powerupTimer -= dt;
    if (state.powerupTimer <= 0) {
      if (state.powerups.length < BALANCE.powerups.maxActive) {
        const pu = spawnPowerup(state, rng);
        state.powerups.push(pu);
        state.nextPowerupId++;
        state.powerupTimer += BALANCE.powerups.spawnInterval;
      } else {
        // Plafond atteint : on réessaie bientôt, dès qu'un slot se libère.
        state.powerupTimer = 0.5;
      }
    }
  }

  // 3. Déplacer les projectiles — ralentis pendant un powerup 'slow'.
  //    Pendant une nova, tous les projectiles sont éliminés.
  if (novaActive) {
    state.projectiles = [];
  } else {
    const moveDt = state.elapsed < state.slowUntil ? dt * BALANCE.powerups.slowFactor : dt;
    for (const p of state.projectiles) {
      p.pos.x += p.vel.x * moveDt;
      p.pos.y += p.vel.y * moveDt;
    }
  }

  // 4. Invulnérabilité : décompte du bouclier du noyau après un dégât.
  if (state.invulnerable > 0) {
    state.invulnerable = Math.max(0, state.invulnerable - dt);
  }

  // 5. Collisions
  const survivors: typeof state.projectiles = [];
  for (const p of state.projectiles) {
    if (hitCore(state, p)) {
      // Le projectile atteint le noyau : absorbé, il disparaît. Le powerup
      // 'shield' bloque la perte de vie (le projectile est quand même absorbé).
      const protectedByShield = state.elapsed < state.shieldUntil;
      if (state.invulnerable <= 0 && !protectedByShield) {
        // Un dégât = exactement une vie perdue, puis courte invulnérabilité
        // pour éviter qu'une salve ne vide toutes les vies d'un coup.
        state.lives -= 1;
        state.invulnerable = BALANCE.invulnerability;
        if (state.lives <= 0) state.gameOver = true;
      }
      continue; // projectile détruit dans tous les cas
    }
    // Renvoi (raquette circulaire ou bouclier libre) : le projectile reste
    // en jeu et repart vers l'extérieur. La garde « se dirige vers le
    // noyau » évite les re-rebonds tant qu'il traverse le bouclier
    // (le score ne compte qu'une fois).
    const deflected =
      state.mode === 'free' ? hitShield(state, p) && movingTowardCore(state, p) : hitPaddle(state, p) && movingTowardCore(state, p);
    if (deflected) {
      reflect(state, p);
      state.score++;
    }
    // Supprimer les projectiles sortis du monde (ex: après rebond raté)
    if (p.pos.x < -50 || p.pos.x > state.world.width + 50 || p.pos.y < -50 || p.pos.y > state.world.height + 50) {
      continue;
    }
    survivors.push(p);
  }
  state.projectiles = survivors;

  // 5b. Powerups : expiration, puis récolte au contact de la raquette
  //     (mode circulaire) ou du bouclier libre (mode 'free'). La récolte
  //     active l'effet jusqu'à elapsed + durée (cumulatif si ramassé à nouveau).
  const kept: typeof state.powerups = [];
  for (const pu of state.powerups) {
    if (state.elapsed >= pu.expiresAt) continue; // expiré, il disparaît
    const collected = state.mode === 'free' ? hitShield(state, pu) : hitPaddle(state, pu);
    if (collected) {
      if (pu.type === 'shield') state.shieldUntil = state.elapsed + BALANCE.powerups.shieldDuration;
      else if (pu.type === 'nova') state.novaUntil = state.elapsed + BALANCE.powerups.novaDuration;
      else state.slowUntil = state.elapsed + BALANCE.powerups.slowDuration;
      continue;
    }
    kept.push(pu);
  }
  state.powerups = kept;

  // 6. Temps
  state.elapsed += dt;
}
