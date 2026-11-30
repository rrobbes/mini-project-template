import { describe, expect, it } from 'vitest';
import { createInitialState, step, BALANCE } from '../index';
import { difficulty, gracePeriod } from '../spawner';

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

  it('les spawns restent réguliers pendant que l\'intervalle diminue', () => {
    const s = createInitialState(1);
    const spawnTimes: number[] = [];
    let lastNextId = s.nextId;
    for (let i = 0; i < 60 * 60; i++) {
      // Sans commande ni raquette utile, la partie peut s'arrêter avant la
      // fin de la mesure : on relance un état si nécessaire.
      if (s.gameOver) break;
      step(s, {}, DT);
      if (s.nextId !== lastNextId) {
        spawnTimes.push(s.elapsed);
        lastNextId = s.nextId;
      }
    }
    // Un spawn dès la fin de la grâce, puis des écarts proches de l'intervalle
    // courant (tolérance d'un pas de simulation). Sans défense, le game over
    // (~13 s) interrompt la mesure après une dizaine de spawns — suffisant.
    expect(spawnTimes.length).toBeGreaterThan(5);
    for (let i = 1; i < spawnTimes.length; i++) {
      const gap = spawnTimes[i] - spawnTimes[i - 1];
      const expected = difficulty(spawnTimes[i - 1]).spawnInterval;
      expect(gap).toBeGreaterThanOrEqual(expected - DT - 1e-9);
      expect(gap).toBeLessThanOrEqual(expected + DT + 1e-9);
    }
  });
});

describe('niveaux de difficulté (choix au départ)', () => {
  it('le niveau par défaut est le niveau normal', () => {
    expect(BALANCE.defaultLevel).toBe(2);
    expect(createInitialState(1).level).toBe(BALANCE.defaultLevel);
  });

  it('le niveau demandé est borné dans [1, nombre de niveaux]', () => {
    expect(createInitialState(1, 'circular', 99).level).toBe(BALANCE.levels.length);
    expect(createInitialState(1, 'circular', -4).level).toBe(1);
    expect(createInitialState(1, 'circular', 2).level).toBe(2);
  });

  it('plus le niveau est haut, plus les projectiles sont rapides et fréquents', () => {
    const easy = difficulty(10, 1);
    const normal = difficulty(10, 2);
    const hard = difficulty(10, 3);
    expect(easy.speed).toBeLessThan(normal.speed);
    expect(normal.speed).toBeLessThan(hard.speed);
    expect(easy.spawnInterval).toBeGreaterThan(normal.spawnInterval);
    expect(normal.spawnInterval).toBeGreaterThan(hard.spawnInterval);
  });

  it('le niveau normal (défaut) correspond exactement à la courbe de base', () => {
    expect(difficulty(25, 2)).toEqual(difficulty(25));
    expect(difficulty(0, BALANCE.defaultLevel).speed).toBe(BALANCE.difficulty.baseSpeed);
  });

  it('la grâce est plus longue en facile, plus courte en difficile', () => {
    expect(gracePeriod(1)).toBeGreaterThan(gracePeriod(2));
    expect(gracePeriod(2)).toBeGreaterThan(gracePeriod(3));
  });

  it('en simulation, le premier projectile arrive plus tôt en niveau 3 qu\'en niveau 1', () => {
    // À t = grâce du niveau normal : le niveau 1 n'a encore rien (grâce plus
    // longue), le niveau 3 a déjà spawn (grâce plus courte).
    const t = gracePeriod(2);
    const easy = createInitialState(1, 'circular', 1);
    const hard = createInitialState(1, 'circular', 3);
    const n = Math.ceil(t / DT) + 2;
    for (let i = 0; i < n && !easy.gameOver; i++) step(easy, {}, DT);
    for (let i = 0; i < n && !hard.gameOver; i++) step(hard, {}, DT);
    expect(easy.elapsed).toBeGreaterThanOrEqual(t);
    expect(easy.projectiles).toHaveLength(0);
    expect(hard.projectiles.length).toBeGreaterThan(0);
  });
});
