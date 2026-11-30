// API publique du moteur — point d'entrée unique.
export * from './types';
export { BALANCE } from './balance';
export { createInitialState } from './state';
export { step } from './step';
export { difficulty, gracePeriod, spawnPowerup, POWERUP_TYPES } from './spawner';
export { DEFAULT_LEVEL, clampLevel } from './balance';
