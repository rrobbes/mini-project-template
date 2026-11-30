// Tests des powerups : apparition, récolte au contact raquette/bouclier,
// effets (shield protège le noyau, nova élimine les projectiles, slow les
// ralentit), expiration, déterminisme.
import { describe, it, expect } from 'vitest';
import { createInitialState, step, BALANCE, PROJECTILE_RADIUS, gracePeriod, spawnPowerup } from '../index';
import { GameState, Powerup, RING_RADII } from '../types';

const DT = 1 / 60;
const P = BALANCE.powerups;

function run(state: GameState, n: number): void {
  for (let i = 0; i < n && !state.gameOver; i++) step(state, {}, DT);
}

/** Plante un projectile sur le noyau (impact immédiat au pas suivant). */
function strikeCore(state: GameState, id: number): void {
  state.projectiles.push({
    id,
    pos: { x: state.core.pos.x, y: state.core.pos.y },
    vel: { x: 0, y: -10 },
    radius: PROJECTILE_RADIUS,
  });
}

/** Plante un powerup donné (position libre pour éviter toute récolte). */
function plantPowerup(state: GameState, type: Powerup['type'], pos = { x: 100, y: 100 }): Powerup {
  const pu: Powerup = { id: 500, pos, radius: P.radius, type, expiresAt: state.elapsed + P.ttl };
  state.powerups.push(pu);
  return pu;
}

describe('apparition des powerups', () => {
  it('aucun powerup avant délai de grâce + intervalle, puis au moins un', () => {
    const state = createInitialState(1);
    state.invulnerable = 1e9; // évite le game over avant le premier spawn
    const firstSpawnAt = gracePeriod(state.level) + P.spawnInterval;
    // Juste avant : rien.
    run(state, Math.floor((firstSpawnAt - 0.2) / DT));
    expect(state.powerups).toHaveLength(0);
    // Un peu après : au moins un powerup posé.
    run(state, Math.ceil(0.5 / DT));
    expect(state.powerups.length).toBeGreaterThan(0);
    const pu = state.powerups[0];
    expect(['shield', 'nova', 'slow']).toContain(pu.type);
    expect(pu.radius).toBe(P.radius);
    // Loin du noyau et dans l'arène.
    const d = Math.hypot(pu.pos.x - state.core.pos.x, pu.pos.y - state.core.pos.y);
    expect(d).toBeGreaterThanOrEqual(P.margin - 1e-6);
    expect(pu.pos.x).toBeGreaterThanOrEqual(P.margin - 1e-6);
    expect(pu.pos.x).toBeLessThanOrEqual(state.world.width - P.margin + 1e-6);
  });

  it('mode circulaire : le powerup apparaît sur un des anneaux visibles (récoltable)', () => {
    const state = createInitialState(1); // mode circulaire
    state.invulnerable = 1e9; // évite le game over avant le premier spawn
    run(state, Math.ceil((gracePeriod(state.level) + P.spawnInterval + 0.5) / DT));
    expect(state.powerups.length).toBeGreaterThan(0);
    const pu = state.powerups[0];
    const d = Math.round(Math.hypot(pu.pos.x - state.core.pos.x, pu.pos.y - state.core.pos.y));
    expect(RING_RADII).toContain(d);
  });

  it('spawnPowerup couvre tous les anneaux visibles en mode circulaire (pas que le petit)', () => {
    const state = createInitialState(1); // circulaire
    // RNG déterministe simple.
    let seed = 123;
    const rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const pu = spawnPowerup(state, rng);
      seen.add(Math.round(Math.hypot(pu.pos.x - state.core.pos.x, pu.pos.y - state.core.pos.y)));
    }
    for (const r of RING_RADII) expect(seen.has(r)).toBe(true);
  });

  it('au plus maxActive powerups posés en même temps, même avec des spawns forcés', () => {
    const state = createInitialState(1);
    state.invulnerable = 1e9; // évite le game over pendant le test
    state.elapsed = gracePeriod(state.level) + 0.01; // saute le délai de grâce
    for (let i = 0; i < Math.ceil((P.ttl + 2) / DT); i++) {
      if (state.powerupTimer > 0.5) state.powerupTimer = 0.5; // force le prochain spawn
      step(state, {}, DT);
      expect(state.powerups.length).toBeLessThanOrEqual(P.maxActive);
    }
    expect(state.powerups.length).toBeGreaterThan(0); // des powerups ont bien spawn puis expiré
  });

  it('un powerup non récolté expire après ttl secondes', () => {
    const state = createInitialState(1);
    const pu = plantPowerup(state, 'slow');
    pu.expiresAt = state.elapsed + 0.05;
    run(state, Math.ceil(0.2 / DT));
    expect(state.powerups).toHaveLength(0);
    expect(state.slowUntil).toBe(0); // pas récolté : aucun effet
  });
});

describe('récolte au contact de la raquette / du bouclier', () => {
  it('mode circulaire : powerup sur la raquette → effet activé, powerup retiré', () => {
    const state = createInitialState(1); // raquette à angle 0 → centre (520, 400)
    plantPowerup(state, 'shield', { x: state.core.pos.x + state.paddle.distance, y: state.core.pos.y });
    const e0 = state.elapsed;
    step(state, {}, DT);
    expect(state.powerups).toHaveLength(0);
    expect(state.shieldUntil).toBeCloseTo(e0 + P.shieldDuration, 10);
  });

  it('chaque type active son propre effet', () => {
    for (const type of ['nova', 'slow'] as const) {
      const state = createInitialState(1);
      plantPowerup(state, type, { x: state.core.pos.x + state.paddle.distance, y: state.core.pos.y });
      step(state, {}, DT);
      if (type === 'nova') expect(state.novaUntil).toBeGreaterThan(state.elapsed);
      else expect(state.slowUntil).toBeGreaterThan(state.elapsed);
    }
  });

  it('mode libre : powerup sous le bouclier → récolté', () => {
    const state = createInitialState(1, 'free');
    plantPowerup(state, 'slow', { x: state.shield.pos.x, y: state.shield.pos.y });
    step(state, {}, DT);
    expect(state.powerups).toHaveLength(0);
    expect(state.slowUntil).toBeGreaterThan(state.elapsed);
  });

  it('un powerup loin de la raquette n\'est pas récolté', () => {
    const state = createInitialState(1);
    plantPowerup(state, 'shield', { x: 100, y: 100 });
    step(state, {}, DT);
    expect(state.powerups).toHaveLength(1);
    expect(state.shieldUntil).toBe(0);
  });
});

describe('effet shield : protection du noyau', () => {
  it('pendant le bouclier, un impact sur le noyau ne retire aucune vie', () => {
    const state = createInitialState(1);
    state.shieldUntil = state.elapsed + P.shieldDuration;
    strikeCore(state, 90);
    step(state, {}, DT);
    expect(state.lives).toBe(BALANCE.coreLives); // aucune vie perdue
    expect(state.projectiles).toHaveLength(0);  // projectile absorbé quand même
    expect(state.invulnerable).toBe(0);          // pas d'invulnérabilité non plus
    expect(state.gameOver).toBe(false);
  });

  it('après expiration du bouclier, un impact retire une vie normalement', () => {
    const state = createInitialState(1);
    state.shieldUntil = state.elapsed + 0.05; // expire presque tout de suite
    run(state, Math.ceil(0.1 / DT));
    strikeCore(state, 90);
    step(state, {}, DT);
    expect(state.lives).toBe(BALANCE.coreLives - 1);
  });
});

describe('effet nova : élimination de tous les projectiles', () => {
  it('pendant la nova, les projectiles existants sont éliminés et aucun spawn', () => {
    const state = createInitialState(1);
    state.novaUntil = state.elapsed + P.novaDuration;
    strikeCore(state, 90);
    state.projectiles.push({ id: 91, pos: { x: 700, y: 100 }, vel: { x: -50, y: 0 }, radius: PROJECTILE_RADIUS });
    step(state, {}, DT);
    expect(state.projectiles).toHaveLength(0); // tous éliminés dès le premier pas
    run(state, Math.ceil(P.novaDuration / DT)); // toute la fenêtre
    expect(state.projectiles).toHaveLength(0); // aucun spawn pendant la nova
    expect(state.lives).toBe(BALANCE.coreLives); // le noyau n'a rien subi
  });

  it('après la nova, les spawns de projectiles reprennent', () => {
    const state = createInitialState(1);
    state.novaUntil = state.elapsed + 0.2;
    run(state, Math.ceil(1.5 / DT)); // nova expirée, délai de grâce passé
    run(state, Math.ceil(2 / DT));
    expect(state.projectiles.length).toBeGreaterThan(0);
  });
});

describe('effet slow : ralentissement des projectiles', () => {
  it('le déplacement par pas est multiplié par slowFactor pendant le slow', () => {
    const mk = () => {
      const s = createInitialState(1);
      s.projectiles.push({ id: 77, pos: { x: 400, y: 700 }, vel: { x: 0, y: -100 }, radius: PROJECTILE_RADIUS });
      return s;
    };
    const normal = mk();
    run(normal, 6);
    const slowed = mk();
    slowed.slowUntil = slowed.elapsed + P.slowDuration;
    run(slowed, 6);
    const dNormal = 700 - normal.projectiles[0].pos.y;
    const dSlowed = 700 - slowed.projectiles[0].pos.y;
    expect(dNormal).toBeCloseTo(100 * (6 * DT), 5);
    expect(dSlowed).toBeCloseTo(100 * P.slowFactor * (6 * DT), 5);
    expect(dSlowed / dNormal).toBeCloseTo(P.slowFactor, 5);
  });
});

describe('déterminisme avec powerups', () => {
  it('même seed et mêmes commandes → état identique (powerups compris)', () => {
    const a = createInitialState(11);
    const b = createInitialState(11);
    for (let i = 0; i < 900 && !a.gameOver; i++) {
      step(a, { paddleAngle: 1.2 }, DT);
      step(b, { paddleAngle: 1.2 }, DT);
    }
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.powerups.length + a.projectiles.length).toBeGreaterThan(0); // du contenu est apparu
  });
});
