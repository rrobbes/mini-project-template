// CLI agent pour DEFLECT — état persisté entre les invocations.
// Usage : deflect-cli <commande> [argument]
//   state                 affiche l'état complet de la partie
//   move <angle>          fixe l'angle cible de la raquette (mode circulaire)
//   dist <n>              fixe la distance cible de la raquette au noyau (px,
//                         clampée [60, 360]) — change d'anneau visible (mode circulaire)
//   shield <x> <y>        fixe la position cible du bouclier (mode libre)
//   mode <circular|free>  change de mode (repart d'une nouvelle partie)
//   step [n]              avance la simulation de n pas (défaut 1, 1 pas = 1/60 s)
//   reset [circular|free] [niveau 1-3]  repart d'une nouvelle partie
//                                       (mode défaut : circulaire, niveau défaut : 2)
// Fichier de session : .deflect-session.json (ou $DEFLECT_SESSION).
import { createInitialState, GameMode, clampLevel, BALANCE } from '../src/engine';
import { advance, applyCommand, loadSession, saveSession } from '../src/controls/cli';

const args = process.argv.slice(2);
const cmd = args[0];

const parseMode = (value: string | undefined): GameMode | null => {
  if (value === 'circular' || value === 'free') return value;
  return null;
};

switch (cmd) {
  case 'state': {
    const session = loadSession();
    console.log(JSON.stringify(session.state, null, 2));
    break;
  }
  case 'move': {
    const angle = parseFloat(args[1]);
    if (Number.isNaN(angle)) { console.error('angle requis (radians)'); process.exit(1); }
    const session = loadSession();
    if (session.state.gameOver) { console.error('partie terminée — faites reset'); process.exit(1); }
    if (session.state.mode === 'free') { console.error('mode bouclier libre — utilisez shield <x> <y>'); process.exit(1); }
    applyCommand(session, { paddleAngle: angle });
    saveSession(session);
    console.log(JSON.stringify({ targetAngle: session.targetAngle, paddle: session.state.paddle }));
    break;
  }
  case 'dist': {
    const d = parseFloat(args[1]);
    if (Number.isNaN(d)) { console.error('distance requise (px)'); process.exit(1); }
    const session = loadSession();
    if (session.state.gameOver) { console.error('partie terminée — faites reset'); process.exit(1); }
    if (session.state.mode === 'free') { console.error('mode bouclier libre — utilisez shield <x> <y>'); process.exit(1); }
    applyCommand(session, { paddleDistance: d });
    saveSession(session);
    console.log(JSON.stringify({ targetDistance: session.targetDistance, paddle: session.state.paddle }));
    break;
  }
  case 'shield': {
    const x = parseFloat(args[1]);
    const y = parseFloat(args[2]);
    if (Number.isNaN(x) || Number.isNaN(y)) { console.error('coordonnées requises : shield <x> <y>'); process.exit(1); }
    const session = loadSession();
    if (session.state.gameOver) { console.error('partie terminée — faites reset'); process.exit(1); }
    if (session.state.mode === 'circular') { console.error('mode circulaire — utilisez move <angle>'); process.exit(1); }
    applyCommand(session, { shieldTarget: { x, y } });
    saveSession(session);
    console.log(JSON.stringify({ targetPos: session.targetPos, shield: session.state.shield }));
    break;
  }
  case 'mode': {
    const mode = parseMode(args[1]);
    if (!mode) { console.error('mode requis : circular ou free'); process.exit(1); }
    const fresh = { state: createInitialState(1, mode), targetAngle: null, targetDistance: null, targetPos: null };
    saveSession(fresh);
    console.log(JSON.stringify({ ok: true, mode }));
    break;
  }
  case 'step': {
    const n = Math.max(1, parseInt(args[1] ?? '1', 10) || 1);
    const session = loadSession();
    advance(session, n);
    saveSession(session);
    console.log(JSON.stringify(session.state, null, 2));
    break;
  }
  case 'reset': {
    const mode = parseMode(args[1]) ?? 'circular';
    const level = args[2] !== undefined ? clampLevel(parseInt(args[2], 10) || BALANCE.defaultLevel) : BALANCE.defaultLevel;
    const fresh = { state: createInitialState(1, mode, level), targetAngle: null, targetDistance: null, targetPos: null };
    saveSession(fresh);
    console.log(JSON.stringify({ ok: true, mode, level: fresh.state.level }));
    break;
  }
  default:
    console.log('Usage: deflect-cli <state|move <angle>|dist <n>|shield <x> <y>|mode <circular|free>|step [n]|reset [circular|free] [niveau 1-3]>');
    process.exit(cmd ? 1 : 0);
}
