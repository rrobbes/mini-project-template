// Test de parité étape 10 : même seed et même suite de commandes donnent
// exactement le même état final en passant par le moteur directement et en
// passant par la CLI (cli/deflect-cli.ts) en sous-processus.
import { describe, it, expect, afterEach } from 'vitest';

import { execFileSync } from 'node:child_process';

import * as fs from 'node:fs';

import * as os from 'node:os';

import * as path from 'node:path';

import { createInitialState, step, Command, GameState } from '../../src/engine';

const DT = 1 / 60;

// Racine du projet (cli/__tests__ → ../..).
const ROOT = path.resolve(__dirname, '..', '..');
const TSX_CLI = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const CLI = path.join(ROOT, 'cli', 'deflect-cli.ts');

const SESSION = path.join(os.tmpdir(), `deflect-parity-session-${process.pid}.json`);

afterEach(() => {
  if (fs.existsSync(SESSION)) fs.rmSync(SESSION);
  if (fs.existsSync(`${SESSION}.tmp`)) fs.rmSync(`${SESSION}.tmp`);
});

/** Invoque la CLI réelle en sous-processus avec sa propre session isolée. */
function runCli(...args: string[]): string {
  return execFileSync(process.execPath, [TSX_CLI, CLI, ...args], {
    cwd: ROOT,
    env: { ...process.env, DEFLECT_SESSION: SESSION },
    encoding: 'utf-8',
  });
}

/** Simule la même suite de commandes directement dans le moteur. */
function runEngine(commands: { angle: number; steps: number }[], seed = 1): GameState {
  const state = createInitialState(seed);
  for (const { angle, steps } of commands) {
    const cmd: Command = { paddleAngle: angle };
    for (let i = 0; i < steps && !state.gameOver; i++) step(state, cmd, DT);
  }
  return state;
}

describe('parité moteur ↔ CLI (étape 10)', () => {
  it(
    'même seed et mêmes commandes → état final identique',
    { timeout: 60000 },
    () => {
      // Suite de commandes identique des deux côtés (reset CLI = seed 1).
      const script = [
        { angle: 1.2, steps: 30 },
        { angle: -0.8, steps: 60 },
        { angle: 2.9, steps: 30 },
      ];

      // Chemin 1 : le moteur directement.
      const engineState = runEngine(script, 1);

      // Chemin 2 : la CLI en sous-processus, commande par commande.
      runCli('reset');
      for (const { angle, steps } of script) {
        runCli('move', String(angle));
        runCli('step', String(steps));
      }
      const cliState = JSON.parse(runCli('state'));

      expect(JSON.stringify(cliState)).toBe(JSON.stringify(engineState));
    },
  );

  it(
    'parité avec commandes de distance (move + dist) — anneaux',
    { timeout: 60000 },
    () => {
      const script = [
        { angle: 1.2, dist: 200, steps: 30 },
        { angle: -0.8, dist: 120, steps: 60 },
        { angle: 2.9, dist: 352, steps: 30 },
      ];

      // Moteur direct : mêmes commandes {paddleAngle, paddleDistance}.
      const engineState = createInitialState(1);
      for (const { angle, dist, steps } of script) {
        const cmd: Command = { paddleAngle: angle, paddleDistance: dist };
        for (let i = 0; i < steps && !engineState.gameOver; i++) step(engineState, cmd, DT);
      }

      // CLI en sous-processus.
      runCli('reset');
      for (const { angle, dist, steps } of script) {
        runCli('move', String(angle));
        runCli('dist', String(dist));
        runCli('step', String(steps));
      }
      const cliState = JSON.parse(runCli('state'));

      expect(JSON.stringify(cliState)).toBe(JSON.stringify(engineState));
      expect(cliState.paddle.distance).toBe(352); // la dernière distance a été appliquée
    },
  );
});
