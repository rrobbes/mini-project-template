// Tests du contrôle clavier : rotation maintenue (gauche/droite), changement
// d'anneau par paliers (haut/bas), disposition ZQSD, mode bouclier libre.
import { describe, it, expect } from 'vitest';
import { createInitialState, step, BALANCE } from '../../engine';
import { KeyboardController, RING_RADII, getKeyLayout, setKeyLayout } from '../keyboard';

const DT = 1 / 60;

describe('KeyboardController — mode circulaire', () => {
  it('gauche/droite maintenus font tourner la raquette en continu', () => {
    const kb = new KeyboardController('arrows');
    const s = createInitialState(1);
    kb.keyDown('ArrowRight');
    for (let i = 0; i < 60; i++) step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.angle).toBeGreaterThan(BALANCE.keyboard.angleSpeed * 0.9);
    kb.keyUp('ArrowRight');
    const a = s.paddle.angle;
    for (let i = 0; i < 30; i++) step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.angle).toBeCloseTo(a, 10); // relâché : ne tourne plus
  });

  it('haut/bas changent d’anneau par paliers (anneaux visibles)', () => {
    const kb = new KeyboardController('arrows');
    const s = createInitialState(1); // distance initiale 120 = premier anneau
    step(s, kb.getCommand(s, DT), DT); // initialise la cible de distance
    kb.keyDown('ArrowUp');
    step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.distance).toBe(200);
    kb.keyUp('ArrowUp');
    kb.keyDown('ArrowUp');
    step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.distance).toBe(280);
    kb.keyUp('ArrowUp');
    kb.keyDown('ArrowDown');
    step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.distance).toBe(200);
    // Borné au plus petit anneau même avec plusieurs appuis vers le bas.
    for (let i = 0; i < 5; i++) {
      kb.keyUp('ArrowDown');
      kb.keyDown('ArrowDown');
      step(s, kb.getCommand(s, DT), DT);
    }
    expect(s.paddle.distance).toBe(RING_RADII[0]);
  });

  it('un appui répété (repeat) ne change pas d’anneau deux fois', () => {
    const kb = new KeyboardController('arrows');
    const s = createInitialState(1);
    step(s, kb.getCommand(s, DT), DT);
    expect(kb.keyDown('ArrowUp')).toBe(true);
    expect(kb.keyDown('ArrowUp')).toBe(false); // repeat ignoré
    step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.distance).toBe(200);
  });

  it('disposition zqsd : Z/S = haut/bas, Q/D = gauche/droite', () => {
    const kb = new KeyboardController('zqsd');
    const s = createInitialState(1);
    step(s, kb.getCommand(s, DT), DT);
    kb.keyDown('KeyZ');
    step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.distance).toBe(200);
    kb.keyUp('KeyZ');
    kb.keyDown('KeyD');
    for (let i = 0; i < 30; i++) step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.angle).toBeGreaterThan(0);
    // Les flèches ne font rien dans cette disposition.
    kb.keyUp('KeyD');
    const d0 = s.paddle.distance;
    kb.keyDown('ArrowUp');
    step(s, kb.getCommand(s, DT), DT);
    expect(s.paddle.distance).toBe(d0);
  });
});

describe('KeyboardController — mode bouclier libre', () => {
  it('les touches déplacent la cible du bouclier en 2D', () => {
    const kb = new KeyboardController('arrows');
    const s = createInitialState(1, 'free'); // bouclier parti de (520, 400)
    kb.keyDown('ArrowRight');
    kb.keyDown('ArrowUp');
    for (let i = 0; i < 60; i++) step(s, kb.getCommand(s, DT), DT);
    expect(s.shield.pos.x).toBeGreaterThan(520);
    expect(s.shield.pos.y).toBeLessThan(400);
  });
});

describe('disposition persistée', () => {
  it('setKeyLayout/getKeyLayout font un aller-retour', () => {
    setKeyLayout('zqsd');
    expect(getKeyLayout()).toBe('zqsd');
    setKeyLayout('arrows');
    expect(getKeyLayout()).toBe('arrows');
  });
});
