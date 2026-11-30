// Tests de la session CLI persistante : chargement, sauvegarde, corruption,
// commande d'angle cible appliquée par le moteur.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  CliSession,
  loadSession,
  saveSession,
  applyCommand,
  advance,
} from '../cli';
import { createInitialState, step } from '../../engine';
import { BALANCE } from '../../engine/balance';

const DT = 1 / 60;
const SESSION = path.join(os.tmpdir(), `deflect-test-session-${process.pid}.json`);

beforeEach(() => {
  vi.stubEnv('DEFLECT_SESSION', SESSION);
});

afterEach(() => {
  vi.unstubAllEnvs();
  if (fs.existsSync(SESSION)) fs.rmSync(SESSION);
});

describe('session persistante', () => {
  it('fichier absent → partie neuve', () => {
    const session = loadSession();
    expect(session.state.score).toBe(0);
    expect(session.state.elapsed).toBe(0);
    expect(session.state.projectiles).toEqual([]);
    expect(session.targetAngle).toBeNull();
  });

  it('une session sauvegardée se recharge à l\'identique', () => {
    const session: CliSession = {
      state: createInitialState(5),
      targetAngle: null,
      targetPos: null,
    };
    applyCommand(session, { paddleAngle: 1.5 });
    advance(session, 90);
    saveSession(session);

    const reloaded = loadSession();
    expect(reloaded.targetAngle).toBe(1.5);
    expect(JSON.stringify(reloaded.state)).toBe(JSON.stringify(session.state));
  });

  it('fichier corrompu → partie neuve (pas de crash)', () => {
    fs.writeFileSync(SESSION, '{ ceci n\'est pas du json');
    const session = loadSession();
    expect(session.state.score).toBe(0);
    expect(session.state.elapsed).toBe(0);
    expect(session.targetAngle).toBeNull();
  });

  it('fichier valide mais état incohérent → partie neuve', () => {
    fs.writeFileSync(SESSION, JSON.stringify({ state: { score: 'x' } }));
    const session = loadSession();
    expect(session.state.score).toBe(0);
  });
});

describe('commande d\'angle cible', () => {
  it('applyCommand sans angle ne change pas la cible', () => {
    const session = loadSession();
    applyCommand(session, {});
    expect(session.targetAngle).toBeNull();
  });

  it('l\'angle cible est atteint instantanément au premier pas', () => {
    const session = loadSession();
    applyCommand(session, { paddleAngle: Math.PI });
    expect(session.state.paddle.angle).toBe(0); // pas encore simulé

    advance(session, 1); // un seul pas suffit
    expect(session.state.paddle.angle).toBeCloseTo(Math.PI, 10);
  });

  it('advance s\'arrête dès que la partie est terminée (3 vies, invulnérabilité comprise)', () => {
    const session = loadSession();
    // Impact sur le noyau : une vie perdue, partie continue.
    const strikeCore = (id: number) =>
      session.state.projectiles.push({
        id,
        pos: { x: session.state.core.pos.x, y: session.state.core.pos.y },
        vel: { x: 0, y: -10 },
        radius: 8,
      });
    strikeCore(90);
    advance(session, 10);
    expect(session.state.gameOver).toBe(false);
    expect(session.state.lives).toBe(2);

    advance(session, 120); // > 1,5 s : l'invulnérabilité expire
    strikeCore(91);
    advance(session, 10);
    expect(session.state.lives).toBe(1);
    expect(session.state.gameOver).toBe(false);

    advance(session, 120);
    strikeCore(92);
    advance(session, 10);
    expect(session.state.lives).toBe(0);
    expect(session.state.gameOver).toBe(true); // game over à la 3e vie perdue
  });
});

describe('commande de distance cible (anneaux)', () => {
  it('applyCommand paddleDistance est conservé et persisté entre save/load', () => {
    const session = loadSession();
    applyCommand(session, { paddleDistance: 280 });
    expect(session.targetDistance).toBe(280);
    saveSession(session);
    expect(loadSession().targetDistance).toBe(280);
  });

  it('la distance cible est appliquée (clampée) au pas suivant', () => {
    const session = loadSession();
    applyCommand(session, { paddleDistance: 9999 });
    advance(session, 1);
    expect(session.state.paddle.distance).toBe(BALANCE.paddle.maxDistance);
    applyCommand(session, { paddleDistance: 200 });
    advance(session, 1);
    expect(session.state.paddle.distance).toBe(200);
  });

  it('une ancienne session sans targetDistance reprend proprement (null)', () => {
    fs.writeFileSync(
      SESSION,
      JSON.stringify({ state: createInitialState(1), targetAngle: 1.5, targetPos: null }),
    );
    const reloaded = loadSession();
    expect(reloaded.targetDistance ?? null).toBeNull();
    expect(reloaded.targetAngle).toBeCloseTo(1.5, 10);
  });
});

describe('session CLI en mode bouclier libre', () => {
  it('la cible 2D est conservée entre save et load', () => {
    const session: CliSession = {
      state: createInitialState(1, 'free'),
      targetAngle: null,
      targetPos: { x: 200, y: 300 },
    };
    saveSession(session);
    const reloaded = loadSession();
    expect(reloaded.state.mode).toBe('free');
    expect(reloaded.targetPos).toEqual({ x: 200, y: 300 });
  });

  it('shieldTarget est appliqué par le moteur au pas suivant (vitesse bornée)', () => {
    const session: CliSession = {
      state: createInitialState(1, 'free'),
      targetAngle: null,
      targetPos: null,
    };
    applyCommand(session, { shieldTarget: { x: 60, y: 60 } });
    const before = { ...session.state.shield.pos };
    advance(session, 1);
    const moved = Math.hypot(
      session.state.shield.pos.x - before.x,
      session.state.shield.pos.y - before.y,
    );
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThanOrEqual(BALANCE.freeShield.speed * DT + 0.01);
  });

  it('une session circulaire antérieure (sans mode ni bouclier) reprend proprement', () => {
    const old = {
      state: { ...createInitialState(1), mode: undefined, shield: undefined },
      targetAngle: 1.5,
    };
    fs.writeFileSync(SESSION, JSON.stringify(old));
    const reloaded = loadSession();
    expect(reloaded.state.mode).toBe('circular');
    expect(reloaded.state.shield.pos).toBeDefined();
    expect(reloaded.targetPos).toBeNull();
    expect(reloaded.targetAngle).toBeCloseTo(1.5, 10);
  });

  it('parité moteur direct ↔ session CLI en mode libre (même seed, mêmes commandes)', () => {
    const direct = createInitialState(7, 'free');
    const cmds = [
      { x: 100, y: 100 },
      { x: 700, y: 650 },
      { x: 400, y: 120 },
    ];
    for (const c of cmds) step(direct, { shieldTarget: c }, DT);
    // La cible persiste dans la session comme l'angle cible : le pas final
    // du moteur direct doit donc réutiliser la dernière commande.
    step(direct, { shieldTarget: cmds[cmds.length - 1] }, DT);

    const session: CliSession = {
      state: createInitialState(7, 'free'),
      targetAngle: null,
      targetPos: null,
    };
    for (const c of cmds) {
      applyCommand(session, { shieldTarget: c });
      advance(session, 1);
    }
    advance(session, 1); // commande vide, comme step(direct, {}, DT)

    expect(session.state.shield.pos.x).toBeCloseTo(direct.shield.pos.x, 10);
    expect(session.state.shield.pos.y).toBeCloseTo(direct.shield.pos.y, 10);
    expect(session.state.elapsed).toBeCloseTo(direct.elapsed, 10);
  });
});
