// Contrôleur CLI : session agent persistante réutilisant le moteur tel quel.
// L'état de la partie est sérialisé en JSON entre les invocations de la CLI,
// ce qui permet la boucle agent : lire l'état, décider, avancer, relire.
import * as fs from 'node:fs';
import { Command, GameState, createInitialState, step, WORLD_SIZE } from '../engine';
import { BALANCE, clampLevel } from '../engine/balance';

/** Pas de simulation fixe — garantit un moteur déterministe. */
export const DT = 1 / 60;

export interface CliSession {
  state: GameState;
  /** Angle cible de la raquette (commande en attente), ou null. */
  targetAngle: number | null;
  /** Distance cible de la raquette au noyau (anneaux, mode circulaire), ou null. */
  targetDistance?: number | null;
  /** Position cible du bouclier libre (commande en attente), ou null. */
  targetPos: { x: number; y: number } | null;
}

/** Chemin du fichier de session (personnalisable via DEFLECT_SESSION). */
export function sessionPath(): string {
  return process.env.DEFLECT_SESSION ?? '.deflect-session.json';
}

/** Vérifie qu'un objet chargé ressemble bien à un état de jeu. */
function isGameState(value: unknown): value is GameState {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.world === 'object' && s.world !== null &&
    typeof (s.world as { width?: unknown }).width === 'number' &&
    typeof (s.world as { height?: unknown }).height === 'number' &&
    typeof s.score === 'number' &&
    typeof s.elapsed === 'number' &&
    typeof s.gameOver === 'boolean' &&
    typeof s.seed === 'number' &&
    Array.isArray(s.projectiles) &&
    typeof s.paddle === 'object' && s.paddle !== null &&
    typeof s.core === 'object' && s.core !== null
  );
}

/**
 * Charge la session depuis le fichier, ou repart d'un état initial neuf
 * si le fichier est absent ou corrompu.
 */
export function loadSession(seed: number = 1): CliSession {
  const path = sessionPath();
  if (fs.existsSync(path)) {
    try {
      const data = JSON.parse(fs.readFileSync(path, 'utf-8'));
      const state = data?.state ?? data;
      if (isGameState(state)) {
        // Sessions créées avant l'introduction de spawnTimer / du mode libre /
        // du niveau : reprise propre avec les valeurs par défaut.
        if (typeof state.spawnTimer !== 'number') state.spawnTimer = 0;
        // Sessions créées avant l'introduction des powerups.
        if (!Array.isArray(state.powerups)) state.powerups = [];
        if (typeof state.powerupTimer !== 'number') state.powerupTimer = BALANCE.powerups.spawnInterval;
        if (typeof state.nextPowerupId !== 'number') state.nextPowerupId = 1;
        if (typeof state.shieldUntil !== 'number') state.shieldUntil = 0;
        if (typeof state.novaUntil !== 'number') state.novaUntil = 0;
        if (typeof state.slowUntil !== 'number') state.slowUntil = 0;
        if (state.mode !== 'free') state.mode = 'circular';
        if (typeof state.level !== 'number') state.level = BALANCE.defaultLevel;
        if (typeof state.world !== 'object' || state.world === null || typeof state.world.width !== 'number') {
          state.world = { width: WORLD_SIZE, height: WORLD_SIZE };
        }
        if (typeof state.shield?.pos?.x !== 'number' || typeof state.shield?.pos?.y !== 'number') {
          state.shield = { pos: { x: state.core.pos.x + state.paddle.distance, y: state.core.pos.y } };
        }
        const targetPos =
          typeof data?.targetPos?.x === 'number' && typeof data?.targetPos?.y === 'number'
            ? { x: data.targetPos.x, y: data.targetPos.y }
            : null;
        return {
          state,
          targetAngle: typeof data?.targetAngle === 'number' ? data.targetAngle : null,
          targetDistance: typeof data?.targetDistance === 'number' ? data.targetDistance : null,
          targetPos,
        };
      }
    } catch {
      // Fichier corrompu : on repart d'une nouvelle partie.
    }
  }
  return { state: createInitialState(seed), targetAngle: null, targetDistance: null, targetPos: null };
}

/** Écrit la session sur disque (atomic write pour éviter les sessions à moitié écrites). */
export function saveSession(session: CliSession): void {
  const tmp = `${sessionPath()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(session, null, 2));
  fs.renameSync(tmp, sessionPath());
}

/**
 * Enregistre une commande de déplacement (angle ou position cible).
 * Le mouvement effectif est appliqué par le moteur au pas suivant
 * (orientation instantanée ou vitesse bornée) — la CLI ne contourne
 * pas le moteur.
 */
export function applyCommand(session: CliSession, cmd: Command): void {
  if (cmd.paddleAngle !== undefined) session.targetAngle = cmd.paddleAngle;
  if (cmd.paddleDistance !== undefined) session.targetDistance = cmd.paddleDistance;
  if (cmd.shieldTarget !== undefined) session.targetPos = { ...cmd.shieldTarget };
}

/** Avance la simulation de n pas (dt fixe), avec la commande en attente. */
export function advance(session: CliSession, n: number): void {
  const cmd: Command =
    session.state.mode === 'free'
      ? session.targetPos === null
        ? {}
        : { shieldTarget: session.targetPos }
      : {
          ...(session.targetAngle !== null ? { paddleAngle: session.targetAngle } : {}),
          ...(session.targetDistance != null ? { paddleDistance: session.targetDistance } : {}),
        };
  for (let i = 0; i < n && !session.state.gameOver; i++) {
    step(session.state, cmd, DT);
  }
}
