import { describe, expect, it } from 'vitest';
import { createInitialState, step, BALANCE } from '../index';
import { difficulty } from '../spawner';

const DT = 1 / 60;

describe('courbe de difficulté', () => {
  it('aucun projectile pendant le délai de grâce', () => {
    const s = createInitialState(1);
    for (let i = 0; i < Math.round(BALANCE.difficulty.gracePeriod / DT); i++) step(s, {}, DT);
    expect(s.elapsed).toBeGreaterThanOrEqual(BALANCE.difficulty.gracePeriod - 1e-9);
    expect(s.projectiles).toHaveLength(0);
  });

  it('des projectiles apparaissent dès la fin de la grâce', () => {
    const s = createInitialState(1);
    for (let i = 0; i < Math.round((BALANCE.difficulty.gracePeriod + 2) / DT); i++) step(s, {}, DT);
    expect(s.projectiles.length).toBeGreaterThan(0);
  });

  it('la vitesse monte avec le temps et reste plafonnée', () => {
    const { baseSpeed, speedRamp, maxSpeed } = BALANCE.difficulty;
    expect(difficulty(0).speed).toBe(baseSpeed);
    expect(difficulty(10).speed).toBeCloseTo(baseSpeed + 10 * speedRamp, 6);
    expect(difficulty(1000).speed).toBe(maxSpeed);
  });

  it("l'intervalle de spawn diminue progressivement jusqu'au plancher", () => {
    const { baseSpawnInterval, minSpawnInterval, spawnRampTime } = BALANCE.difficulty;
    expect(difficulty(0).spawnInterval).toBe(baseSpawnInterval);
    expect(difficulty(spawnRampTime).spawnInterval).toBeCloseTo(minSpawnInterval, 9);
    expect(difficulty(10 * spawnRampTime).spawnInterval).toBeCloseTo(minSpawnInterval, 9);
    // Aucun saut brutal : l'intervalle ne remonte jamais et sa pente est
    // bornée par la rampe linéaire.
    const slope = (baseSpawnInterval - minSpawnInterval) / spawnRampTime;
    for (let t = 0; t < spawnRampTime; t += 0.5) {
      const now = difficulty(t).spawnInterval;
      const next = difficulty(t + 0.5).spawnInterval;
      expect(next).toBeLessThanOrEqual(now + 1e-9); // jamais d'augmentation
      expect(now - next).toBeLessThanOrEqual(slope * 0.5 + 1e-9); // pente bornée
    }
  });
});
