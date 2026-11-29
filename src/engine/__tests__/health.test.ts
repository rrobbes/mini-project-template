// Tests des règles de vies du noyau : perte de vie, disparition du
// projectile, invulnérabilité, game over à 0 vie, restart propre.
import { describe, it, expect } from 'vitest';
import { createInitialState, step, BALANCE, PROJECTILE_RADIUS } from '../index';

const DT = 1 / 60;

/** Plante un projectile sur le noyau (impact immédiat au pas suivant). */
function strikeCore(state: ReturnType<typeof createInitialState>, id: number): void {
  state.projectiles.push({
    id,
    pos: { x: state.core.pos.x, y: state.core.pos.y },
    vel: { x: 0, y: -10 },
    radius: PROJECTILE_RADIUS,
  });
}

/** Fait tourner la simulation jusqu'à la fin de l'invulnérabilité. */
function waitForInvulnerabilityEnd(state: ReturnType<typeof createInitialState>): void {
  let guard = 0;
  while (state.invulnerable > 0 && guard++ < 600 && !state.gameOver) {
    step(state, {}, DT);
  }
}

describe('vies du noyau', () => {
  it('une partie commence avec BALANCE.coreLives vies (3)', () => {
    const state = createInitialState(1);
    expect(state.lives).toBe(BALANCE.coreLives);
    expect(state.invulnerable).toBe(0);
    expect(state.gameOver).toBe(false);
  });

  it('un impact retire une seule vie et le projectile disparaît', () => {
    const state = createInitialState(1);
    strikeCore(state, 90);
    step(state, {}, DT);
    expect(state.lives).toBe(BALANCE.coreLives - 1);
    expect(state.projectiles).toHaveLength(0);
    expect(state.gameOver).toBe(false);
    expect(state.invulnerable).toBeGreaterThan(0);
  });

  it('pendant l\'invulnérabilité, un impact n\'enlève pas de vie (projectile absorbé)', () => {
    const state = createInitialState(1);
    strikeCore(state, 90);
    step(state, {}, DT); // premier dégât
    const livesAfterFirst = state.lives;

    // Deux projectiles supplémentaires pendant la fenêtre d'invulnérabilité :
    // absorbés sans dégât au pas suivant.
    strikeCore(state, 91);
    strikeCore(state, 92);
    step(state, {}, DT);
    expect(state.lives).toBe(livesAfterFirst); // aucune vie en plus perdue
    expect(state.projectiles).toHaveLength(0); // tous deux absorbés
  });

  it('l\'invulnérabilité expire après BALANCE.invulnerability secondes', () => {
    const state = createInitialState(1);
    strikeCore(state, 90);
    step(state, {}, DT);
    expect(state.invulnerable).toBeGreaterThan(0);

    waitForInvulnerabilityEnd(state);
    expect(state.invulnerable).toBe(0);

    // Un nouvel impact retire bien une seconde vie.
    strikeCore(state, 91);
    step(state, {}, DT);
    expect(state.lives).toBe(BALANCE.coreLives - 2);
  });

  it('le game over survient à 0 vie, pas avant', () => {
    const state = createInitialState(1);
    for (let hit = 0; hit < BALANCE.coreLives; hit++) {
      strikeCore(state, 90 + hit);
      step(state, {}, DT);
      if (hit < BALANCE.coreLives - 1) {
        expect(state.gameOver).toBe(false);
      }
      waitForInvulnerabilityEnd(state);
    }
    expect(state.lives).toBe(0);
    expect(state.gameOver).toBe(true);
    // Après le game over, la simulation est figée.
    const elapsed = state.elapsed;
    step(state, {}, DT);
    expect(state.elapsed).toBe(elapsed);
  });

  it('rejouer (nouvel état initial) réinitialise vies, invulnérabilité, score et projectiles', () => {
    const first = createInitialState(1);
    strikeCore(first, 90);
    step(first, {}, DT);
    expect(first.lives).toBe(BALANCE.coreLives - 1);

    const fresh = createInitialState(1);
    expect(fresh.lives).toBe(BALANCE.coreLives);
    expect(fresh.invulnerable).toBe(0);
    expect(fresh.score).toBe(0);
    expect(fresh.projectiles).toHaveLength(0);
    expect(fresh.gameOver).toBe(false);
  });

  it('les règles sont identiques quelle que soit la source de commande (déterminisme)', () => {
    // Même séquence d'impacts via des commandes différentes : vies identiques.
    const withMouse = createInitialState(7);
    const withWebcam = createInitialState(7);
    for (let hit = 0; hit < BALANCE.coreLives; hit++) {
      for (const state of [withMouse, withWebcam]) {
        strikeCore(state, 90 + hit);
        const cmd = hit % 2 === 0 ? { paddleAngle: 1.0 } : { paddleAngle: -0.5 };
        step(state, cmd, DT);
        waitForInvulnerabilityEnd(state);
      }
    }
    expect(withMouse.lives).toBe(0);
    expect(withWebcam.lives).toBe(0);
    expect(withMouse.gameOver).toBe(true);
    expect(withWebcam.gameOver).toBe(true);
    // État final identique hors projectiles (déterminisme même seed/commands).
    expect(withWebcam.elapsed).toBeCloseTo(withMouse.elapsed, 10);
  });
});
