// Sons synthétisés en WebAudio — aucun asset externe, aucune dépendance.
// Indépendant de la simulation : échoue silencieusement si l'API manque.
// Activable/désactivable (paramètre « son », persisté en localStorage).

let ctx: AudioContext | null = null;

const SOUND_KEY = 'deflect.sound';
let soundEnabled = true;

/** Son activé ? (persisté ; défaut : oui). */
export function isSoundEnabled(): boolean {
  try {
    const v = localStorage.getItem(SOUND_KEY);
    if (v === 'on') return true;
    if (v === 'off') return false;
  } catch {
    /* stockage indisponible */
  }
  return soundEnabled;
}

/** Active ou coupe tous les effets sonores. */
export function setSoundEnabled(on: boolean): void {
  soundEnabled = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* stockage indisponible : réglage en mémoire pour la session */
  }
}

/** À appeler sur un geste utilisateur (autoplay policy des navigateurs). */
export function initAudio(): void {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Béep court et agréable (rebond de raquette). */
export function playBounce(): void {
  if (!ctx || !isSoundEnabled()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(520, t);
  osc.frequency.exponentialRampToValueAtTime(1040, t + 0.08);
  gain.gain.setValueAtTime(0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.15);
}

/** Impact au noyau : perte d'une vie (bip descendant grave, court). */
export function playHit(): void {
  if (!ctx || !isSoundEnabled()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(300, t);
  osc.frequency.exponentialRampToValueAtTime(70, t + 0.16);
  gain.gain.setValueAtTime(0.22, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.22);
}

/** Explosion grave au game over (baisse de fréquence + bruit filtré). */
export function playExplosion(): void {
  if (!ctx || !isSoundEnabled()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(180, t);
  osc.frequency.exponentialRampToValueAtTime(32, t + 0.5);
  gain.gain.setValueAtTime(0.2, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.6);

  // Bruit blanc filtré, dispersé sur 0,4 s.
  const len = Math.floor(ctx.sampleRate * 0.4);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const noise = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const noiseGain = ctx.createGain();
  noise.buffer = buffer;
  filter.type = 'lowpass';
  filter.frequency.value = 600;
  noiseGain.gain.value = 0.18;
  noise.connect(filter).connect(noiseGain).connect(ctx.destination);
  noise.start(t);
}

/** Powerup récolté : blip ascendant à trois paliers. */
export function playPowerup(): void {
  if (!ctx || !isSoundEnabled()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(660, t);
  osc.frequency.setValueAtTime(990, t + 0.07);
  osc.frequency.exponentialRampToValueAtTime(1320, t + 0.16);
  gain.gain.setValueAtTime(0.14, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.22);
}

/** Petit clic d'interface (boutons). */
export function playUiClick(): void {
  if (!ctx || !isSoundEnabled()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(880, t);
  gain.gain.setValueAtTime(0.08, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.1);
}
