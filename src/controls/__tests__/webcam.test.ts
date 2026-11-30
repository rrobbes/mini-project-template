// Tests du contrôle webcam : conversion position de la main → angle → commande
// moteur. Partie pure uniquement — aucune caméra, aucun import navigateur.
import { describe, it, expect } from 'vitest';
import { createInitialState, step } from '../../engine';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { handToPaddleAngle, palmCenter, webcamCommand, handToShieldTarget, webcamFreeCommand } from '../webcam';

const DT = 1 / 60;

function state() {
  return createInitialState(1);
}

function landmark(x: number, y: number): NormalizedLandmark {
  return { x, y, z: 0, visibility: 1 };
}

describe('palmCenter', () => {
  it('moyenne du poignet et des MCP des 4 doigts (indices 0, 5, 9, 13, 17)', () => {
    const lm = Array.from({ length: 21 }, () => landmark(0, 0));
    lm[0] = landmark(0.2, 0.2);
    lm[5] = landmark(0.4, 0.4);
    lm[9] = landmark(0.6, 0.6);
    lm[13] = landmark(0.8, 0.8);
    lm[17] = landmark(1.0, 1.0);
    const c = palmCenter(lm);
    expect(c.x).toBeCloseTo(0.6, 10);
    expect(c.y).toBeCloseTo(0.6, 10);
  });
});

describe('handToPaddleAngle', () => {
  it('main à gauche de l\'image brute (droite du joueur) → angle 0 après miroir', () => {
    const s = state();
    expect(handToPaddleAngle(s, { x: 0.1, y: 0.5 })).toBeCloseTo(0, 10);
  });

  it('main à droite de l\'image brute (gauche du joueur) → angle π après miroir', () => {
    const s = state();
    expect(handToPaddleAngle(s, { x: 0.9, y: 0.5 })).toBeCloseTo(Math.PI, 10);
  });

  it('main en bas de l\'image → angle π/2', () => {
    const s = state();
    expect(handToPaddleAngle(s, { x: 0.5, y: 0.9 })).toBeCloseTo(Math.PI / 2, 10);
  });

  it('main en haut de l\'image → angle -π/2', () => {
    const s = state();
    expect(handToPaddleAngle(s, { x: 0.5, y: 0.1 })).toBeCloseTo(-Math.PI / 2, 10);
  });

  it('inversion miroir : déplacer la main vers la droite du joueur diminue x brut et augmente l\'angle vers 0', () => {
    const s = state();
    const gaucheJoueur = handToPaddleAngle(s, { x: 0.9, y: 0.5 }); // x brut haut → angle π
    const droiteJoueur = handToPaddleAngle(s, { x: 0.1, y: 0.5 }); // x brut bas → angle 0
    expect(droiteJoueur).toBeCloseTo(0, 10);
    expect(gaucheJoueur).toBeCloseTo(Math.PI, 10);
  });

  it('la distance au centre de l\'image ne change pas l\'angle (contrôle angulaire)', () => {
    const s = state();
    // Même direction (diagonale bas-gauche du joueur) à deux distances.
    const near = handToPaddleAngle(s, { x: 0.4, y: 0.6 });
    const far = handToPaddleAngle(s, { x: 0.1, y: 0.9 });
    expect(near).toBeCloseTo(far, 10);
    expect(near).toBeCloseTo(Math.PI / 4, 10);
  });
});

describe('webcamCommand → moteur', () => {
  it('la commande vise l\'angle de la main', () => {
    const s = state();
    expect(webcamCommand(s, { x: 0.9, y: 0.5 }).paddleAngle).toBeCloseTo(Math.PI, 10);
  });

  it('un pas de simulation oriente instantanément la raquette vers la main', () => {
    const s = state();
    step(s, webcamCommand(s, { x: 0.9, y: 0.5 }), DT); // angle π
    expect(s.paddle.angle).toBeCloseTo(Math.PI, 10);
  });

  it('la raquette suit la main pendant toute la simulation', () => {
    const s = state();
    const cmd = webcamCommand(s, { x: 0.5, y: 0.9 }); // angle π/2
    for (let i = 0; i < 120 && !s.gameOver; i++) step(s, cmd, DT);
    expect(s.paddle.angle).toBeCloseTo(Math.PI / 2, 10);
  });

  it('la main bouge en cours de route : la cible suit', () => {
    const s = state();
    let cmd = webcamCommand(s, { x: 0.5, y: 0.1 }); // haut → -π/2
    for (let i = 0; i < 60 && !s.gameOver; i++) step(s, cmd, DT);
    expect(s.paddle.angle).toBeCloseTo(-Math.PI / 2, 10);
    cmd = webcamCommand(s, { x: 0.1, y: 0.5 }); // droite du joueur → 0
    for (let i = 0; i < 60 && !s.gameOver; i++) step(s, cmd, DT);
    expect(s.paddle.angle).toBeCloseTo(0, 10);
  });
});

describe('mode bouclier libre — webcamFreeCommand', () => {
  it('la main pilote une position 2D (miroir horizontal comme le mode angle)', () => {
    const s = createInitialState(1, 'free');
    const a = handToShieldTarget(s, { x: 0.9, y: 0.5 });
    expect(a.x).toBeCloseTo(80, 6);
    expect(a.y).toBeCloseTo(400, 6);
    const b = handToShieldTarget(s, { x: 0.5, y: 0.25 });
    expect(b.x).toBeCloseTo(400, 6);
    expect(b.y).toBeCloseTo(200, 6);
  });

  it('un pas de simulation déplace le bouclier vers la main, à vitesse bornée', () => {
    const s = createInitialState(1, 'free');
    const before = { ...s.shield.pos };
    step(s, webcamFreeCommand(s, { x: 0.9, y: 0.5 }), DT); // cible (80, 400)
    const moved = Math.hypot(s.shield.pos.x - before.x, s.shield.pos.y - before.y);
    expect(moved).toBeGreaterThan(0);
    expect(s.shield.pos.x).toBeLessThan(before.x); // se dirige vers la cible
  });

  it('la commande angle est ignorée par le moteur en mode libre', () => {
    const s = createInitialState(1, 'free');
    const before = { ...s.shield.pos };
    step(s, webcamCommand(s, { x: 0.9, y: 0.5 }), DT);
    expect(s.shield.pos).toEqual(before); // shieldTarget absent → immobile
  });
});
