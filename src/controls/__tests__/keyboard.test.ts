// Tests des touches d'anneau : en mode souris/webcam, ↑/↓ (ou Z/S selon la
// disposition) changent la distance de la raquette d'un anneau visible à
// l'autre. La visée (angle) reste à la souris — les touches gauche/droite
// ne font rien ici.
import { describe, it, expect } from 'vitest';
import { createInitialState, step, BALANCE } from '../../engine';
import { RingKeysController, RING_RADII, getKeyLayout, setKeyLayout } from '../keyboard';

const DT = 1 / 60;

describe('RingKeysController — anneaux (mode souris/webcam)', () => {
  it('↑/↓ changent la distance cible par paliers d’anneaux visibles', () => {
    const kb = new RingKeysController('arrows');
    const s = createInitialState(1); // distance 120 = premier anneau
    expect(kb.getDistance()).toBeUndefined(); // aucune touche : rien à envoyer
    expect(kb.keyDown('ArrowUp')).toBe(true);
    expect(kb.getDistance()).toBe(200);
    kb.keyDown('ArrowUp');
    expect(kb.getDistance()).toBe(280);
    kb.keyDown('ArrowDown');
    expect(kb.getDistance()).toBe(200);
    // Le moteur applique la distance à la raquette.
    step(s, { paddleDistance: kb.getDistance() }, DT);
    expect(s.paddle.distance).toBe(200);
  });

  it('les touches gauche/droite ne changent pas d’anneau (visée à la souris)', () => {
    const kb = new RingKeysController('arrows');
    expect(kb.keyDown('ArrowLeft')).toBe(false);
    expect(kb.keyDown('ArrowRight')).toBe(false);
    expect(kb.getDistance()).toBeUndefined();
  });

  it('borné au plus petit / plus grand anneau', () => {
    const kb = new RingKeysController('arrows');
    for (let i = 0; i < 10; i++) kb.keyDown('ArrowDown');
    expect(kb.getDistance()).toBe(RING_RADII[0]);
    for (let i = 0; i < 10; i++) kb.keyDown('ArrowUp');
    expect(kb.getDistance()).toBe(RING_RADII[RING_RADII.length - 1]);
    // Et la distance reste dans les bornes du moteur.
    const s = createInitialState(1);
    step(s, { paddleDistance: kb.getDistance() }, DT);
    expect(s.paddle.distance).toBeLessThanOrEqual(BALANCE.paddle.maxDistance);
  });

  it('disposition zqsd : Z/S = haut/bas (key z/s et code KeyZ/KeyS acceptés), les flèches ne font rien', () => {
    const kb = new RingKeysController('zqsd');
    expect(kb.keyDown('ArrowUp')).toBe(false);
    expect(kb.getDistance()).toBeUndefined();
    // key AZERTY/QWERTY ('z') et forme code ('KeyZ') sont toutes deux acceptées.
    expect(kb.keyDown('z')).toBe(true);
    expect(kb.getDistance()).toBe(200);
    kb.keyDown('KeyS');
    expect(kb.getDistance()).toBe(120);
    kb.keyDown('Z'); // majuscule normalisée → haut
    expect(kb.getDistance()).toBe(200);
  });

  it('releaseAll remet la cible à zéro (nouvelle partie)', () => {
    const kb = new RingKeysController('arrows');
    kb.keyDown('ArrowUp');
    expect(kb.getDistance()).toBe(200);
    kb.releaseAll();
    expect(kb.getDistance()).toBeUndefined();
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
