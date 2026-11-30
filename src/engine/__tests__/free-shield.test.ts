// Règles du mode « Bouclier libre » : déplacement 2D borné, anti-camping,
// collisions du segment, score et déterminisme — le tout dans le moteur.
import { describe, expect, it } from 'vitest';
import { createInitialState, step, BALANCE, GameState, Command, Vec2 } from '../index';

const DT = 1 / 60;
const { speed, minCoreDistance, halfLength } = BALANCE.freeShield;

const free = (): GameState => createInitialState(1, 'free');
const distToCore = (s: GameState, p: Vec2 = s.shield.pos) =>
  Math.hypot(p.x - s.core.pos.x, p.y - s.core.pos.y);

describe('mode bouclier libre — état initial', () => {
  it('le mode est libre et le bouclier démarre hors de la zone interdite', () => {
    const s = free();
    expect(s.mode).toBe('free');
    expect(distToCore(s)).toBeGreaterThanOrEqual(minCoreDistance);
    // Le mode circulaire reste le défaut (aucun changement pour l'existant).
    expect(createInitialState(1).mode).toBe('circular');
  });
});

describe('mode bouclier libre — déplacement', () => {
  it('vitesse bornée : un pas ne dépasse jamais speed × dt', () => {
    const s = free();
    const target = { x: 60, y: 60 }; // très loin du point de départ
    const before = { ...s.shield.pos };
    step(s, { shieldTarget: target }, DT);
    const moved = Math.hypot(s.shield.pos.x - before.x, s.shield.pos.y - before.y);
    expect(moved).toBeCloseTo(speed * DT, 6);
    // Direction : vers la cible.
    const dx = s.shield.pos.x - before.x;
    const dy = s.shield.pos.y - before.y;
    expect(dx).toBeLessThan(0);
    expect(dy).toBeLessThan(0);
  });

  it('cible proche : atteinte exactement en un pas, puis immobile', () => {
    const s = free();
    const target = { x: s.shield.pos.x + speed * DT * 0.5, y: s.shield.pos.y };
    step(s, { shieldTarget: target }, DT);
    expect(s.shield.pos.x).toBeCloseTo(target.x, 6);
    expect(s.shield.pos.y).toBeCloseTo(target.y, 6);
    const frozen = { ...s.shield.pos };
    step(s, { shieldTarget: target }, DT);
    expect(s.shield.pos.x).toBeCloseTo(frozen.x, 9);
    expect(s.shield.pos.y).toBeCloseTo(frozen.y, 9);
  });

  it('anti-camping : une cible sur le noyau est repoussée à la distance minimale', () => {
    const s = free();
    const onCore = { x: s.core.pos.x, y: s.core.pos.y };
    for (let i = 0; i < 120; i++) step(s, { shieldTarget: onCore }, DT);
    expect(distToCore(s)).toBeCloseTo(minCoreDistance, 5);
    expect(s.shield.pos.x).toBeGreaterThan(s.core.pos.x); // repoussé côté départ
  });

  it('anti-camping en chemin : glisse autour du noyau et atteint l\'autre côté', () => {
    const s = free();
    s.shield.pos = { x: s.core.pos.x - minCoreDistance, y: s.core.pos.y };
    // Cible de l'autre côté : le chemin direct passerait par le noyau.
    const target = { x: s.core.pos.x + minCoreDistance, y: s.core.pos.y };
    let minSeen = Infinity;
    for (let i = 0; i < 240; i++) {
      step(s, { shieldTarget: target }, DT);
      minSeen = Math.min(minSeen, distToCore(s));
    }
    expect(minSeen).toBeGreaterThanOrEqual(minCoreDistance - 1e-6);
    // Glissement terminé : le bouclier est arrivé (à un pas de vitesse près).
    expect(s.shield.pos.x).toBeCloseTo(target.x, 0);
    expect(s.shield.pos.y).toBeCloseTo(target.y, 0);
  });

  it('le bouclier reste dans l\'arène (marges comprises)', () => {
    const s = free();
    for (let i = 0; i < 120; i++) step(s, { shieldTarget: { x: -500, y: -500 } }, DT);
    expect(s.shield.pos.x).toBeGreaterThanOrEqual(BALANCE.freeShield.arenaMargin + halfLength - 1e-6);
    expect(s.shield.pos.y).toBeGreaterThanOrEqual(BALANCE.freeShield.arenaMargin + halfLength - 1e-6);
  });
});

describe('mode bouclier libre — collisions et score', () => {
  it('un projectile renvoyé par le bouclier vaut 1 point et repart vers l\'extérieur', () => {
    const s = free();
    // Bouclier posé sur la trajectoire : projectile venant de la droite.
    s.shield.pos = { x: s.core.pos.x + minCoreDistance, y: s.core.pos.y };
    const p = {
      id: 99,
      pos: { x: s.shield.pos.x + 10, y: s.core.pos.y },
      vel: { x: -150, y: 0 },
      radius: 8,
    };
    s.projectiles.push(p);
    step(s, {}, DT);
    expect(s.score).toBe(1);
    expect(p.vel.x).toBeGreaterThan(0); // repart vers l'extérieur
    expect(s.projectiles).toHaveLength(1); // reste en jeu
    const before = s.score;
    for (let i = 0; i < 10; i++) step(s, {}, DT);
    expect(s.score).toBe(before); // pas de re-rebond compté
  });

  it('le bouclier renvoie aussi par ses extrémités (segment complet)', () => {
    const s = free();
    s.shield.pos = { x: s.core.pos.x, y: s.core.pos.y - minCoreDistance };
    // Frappe l'extrémité du segment (tangente), pas le centre.
    const p = {
      id: 99,
      pos: { x: s.core.pos.x + halfLength, y: s.shield.pos.y },
      vel: { x: 0, y: 150 },
      radius: 8,
    };
    s.projectiles.push(p);
    step(s, {}, DT);
    expect(s.score).toBe(1);
    expect(p.vel.y).toBeLessThan(0);
  });

  it('les projectiles renvoyés ne sont pas re-renvoyés en traversant le bouclier', () => {
    const s = free();
    s.shield.pos = { x: s.core.pos.x + minCoreDistance, y: s.core.pos.y };
    // Projectile déjà reparti vers l'extérieur, chevauchant le bouclier.
    const p = {
      id: 99,
      pos: { x: s.shield.pos.x, y: s.core.pos.y },
      vel: { x: 150, y: 0 },
      radius: 8,
    };
    s.projectiles.push(p);
    step(s, {}, DT);
    expect(s.score).toBe(0); // traversé sans être compté
    expect(p.vel.x).toBeGreaterThan(0); // non dévié
  });

  it('un impact au noyau coûte exactement une vie (règles partagées)', () => {
    const s = free();
    const p = {
      id: 99,
      pos: { x: s.core.pos.x, y: s.core.pos.y },
      vel: { x: 0, y: -10 },
      radius: 8,
    };
    s.projectiles.push(p);
    step(s, {}, DT);
    expect(s.lives).toBe(BALANCE.coreLives - 1);
    expect(s.gameOver).toBe(false);
    expect(s.invulnerable).toBeGreaterThan(0);
  });
});

describe('mode bouclier libre — déterminisme et isolation des modes', () => {
  it('même seed et mêmes commandes → même état final', () => {
    const run = (): GameState => {
      const s = free();
      for (let i = 0; i < 300; i++) {
        const a = i * 0.05;
        const cmd: Command = {
          shieldTarget: {
            x: s.core.pos.x + Math.cos(a) * (minCoreDistance + 50),
            y: s.core.pos.y + Math.sin(a) * (minCoreDistance + 50),
          },
        };
        step(s, cmd, DT);
      }
      return s;
    };
    const a = run();
    const b = run();
    expect(a.shield.pos.x).toBeCloseTo(b.shield.pos.x, 10);
    expect(a.shield.pos.y).toBeCloseTo(b.shield.pos.y, 10);
    expect(a.elapsed).toBeCloseTo(b.elapsed, 10);
    expect(a.score).toBe(b.score);
  });

  it('en mode circulaire, shieldTarget est ignoré ; en mode libre, paddleAngle est ignoré', () => {
    const circ = createInitialState(1, 'circular');
    const angle0 = circ.paddle.angle;
    step(circ, { shieldTarget: { x: 0, y: 0 } }, DT);
    expect(circ.paddle.angle).toBe(angle0);
    expect(circ.shield.pos.x).toBeCloseTo(circ.core.pos.x + 120, 6); // inchangé

    const fr = free();
    const pos0 = { ...fr.shield.pos };
    step(fr, { paddleAngle: 2 }, DT);
    expect(fr.shield.pos.x).toBeCloseTo(pos0.x, 9);
    expect(fr.shield.pos.y).toBeCloseTo(pos0.y, 9);
  });
});
