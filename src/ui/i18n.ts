// Internationalisation de l'UI (FR/EN). Tous les textes affichés passent par
// t() ; la langue choisie est persistée en localStorage (côté UI, hors moteur).
export type Lang = 'fr' | 'en';

export const STRINGS: Record<Lang, Record<string, string>> = {
  fr: {
    'start.sub': 'Protégez le noyau — renvoyez les projectiles avec le bouclier',
    'start.lives': '3 vies — chaque projectile qui touche le noyau en retire une',
    'start.hintMouse': 'Souris ou webcam : bougez la main devant la caméra pour orienter le bouclier',
    'start.hintWebcam': 'Webcam présélectionnée (?control=webcam) — Espace pour démarrer',
    'start.playMouse': 'JOUER · SOURIS',
    'start.playWebcam': 'JOUER · WEBCAM',
    'start.playKeyboard': 'JOUER · CLAVIER',
    'start.hintKeyboard': 'Clavier : ←/→ tournent la raquette, ↑/↓ changent d’anneau (disposition dans PARAMÈTRES)',
    'start.settings': 'PARAMÈTRES',
    'start.modeLabel.circular': 'MODE : RAQUETTE CIRCULAIRE',
    'start.modeLabel.free': 'MODE : BOUCLIER LIBRE',
    'start.modeInfo.circular': "Raquette circulaire : pilotez l'angle du bouclier autour du noyau",
    'start.modeInfo.free': 'Bouclier libre : déplacez le bouclier en 2D là où vous le voulez',
    'start.levelLabel': 'NIVEAU',
    'level.1': 'FACILE',
    'level.2': 'NORMAL',
    'level.3': 'DIFFICILE',
    'hud.score': 'SCORE',
    'hud.record': 'RECORD',
    'hud.powerup': 'PROCHAIN POWERUP · {s} s',
    'powerup.shield': 'BOUCLIER ACTIF · {s} s',
    'powerup.nova': 'NOVA · AUCUN PROJECTILE · {s} s',
    'powerup.slow': 'PROJECTILES RALENTIS · {s} s',
    'over.title': 'GAME OVER',
    'over.newRecord': 'NOUVEAU RECORD',
    'over.scoreLine': 'Score : {score}   ·   Survie : {s} s',
    'over.record': 'Record : {best}',
    'over.replay': 'REJOUER',
    'over.menu': 'MENU',
    'pause.title': 'PAUSE',
    'pause.hint': 'Échap / P pour reprendre',
    'pause.resume': 'REPRENDRE',
    'pause.menu': 'MENU',
    'toast.webcamStarting': 'Démarrage de la webcam…',
    'toast.webcamActive': 'Webcam active — bougez la main',
    'toast.webcamFallback': 'Webcam indisponible ({why}) — contrôle souris',
    'params.title': 'PARAMÈTRES',
    'params.language': 'LANGUE',
    'params.lang.fr': 'FRANÇAIS',
    'params.lang.en': 'ENGLISH',
    'params.sound': 'SON',
    'params.keys': 'CLAVIER',
    'params.keys.arrows': 'FLÈCHES',
    'params.keys.zqsd': 'ZQSD',
    'params.on': 'ACTIVÉ',
    'params.off': 'COUPÉ',
    'params.back': 'RETOUR',
  },
  en: {
    'start.sub': 'Protect the core — deflect the projectiles with the shield',
    'start.lives': '3 lives — each projectile hitting the core costs one',
    'start.hintMouse': 'Mouse or webcam: move your hand in front of the camera to aim the shield',
    'start.hintWebcam': 'Webcam preselected (?control=webcam) — press Space to start',
    'start.playMouse': 'PLAY · MOUSE',
    'start.playWebcam': 'PLAY · WEBCAM',
    'start.playKeyboard': 'PLAY · KEYBOARD',
    'start.hintKeyboard': 'Keyboard: ←/→ rotate, ↑/↓ switch ring (layout in SETTINGS)',
    'start.settings': 'SETTINGS',
    'start.modeLabel.circular': 'MODE: CIRCULAR PADDLE',
    'start.modeLabel.free': 'MODE: FREE SHIELD',
    'start.modeInfo.circular': 'Circular paddle: steer the shield angle around the core',
    'start.modeInfo.free': 'Free shield: move the shield in 2D wherever you want',
    'start.levelLabel': 'LEVEL',
    'level.1': 'EASY',
    'level.2': 'NORMAL',
    'level.3': 'HARD',
    'hud.score': 'SCORE',
    'hud.record': 'BEST',
    'hud.powerup': 'NEXT POWERUP · {s} s',
    'powerup.shield': 'SHIELD UP · {s} s',
    'powerup.nova': 'NOVA · NO PROJECTILES · {s} s',
    'powerup.slow': 'PROJECTILES SLOWED · {s} s',
    'over.title': 'GAME OVER',
    'over.newRecord': 'NEW RECORD',
    'over.scoreLine': 'Score: {score}   ·   Survived: {s} s',
    'over.record': 'Best: {best}',
    'over.replay': 'PLAY AGAIN',
    'over.menu': 'MENU',
    'pause.title': 'PAUSED',
    'pause.hint': 'Esc / P to resume',
    'pause.resume': 'RESUME',
    'pause.menu': 'MENU',
    'toast.webcamStarting': 'Starting webcam…',
    'toast.webcamActive': 'Webcam active — move your hand',
    'toast.webcamFallback': 'Webcam unavailable ({why}) — mouse control',
    'params.title': 'SETTINGS',
    'params.language': 'LANGUAGE',
    'params.lang.fr': 'FRANÇAIS',
    'params.lang.en': 'ENGLISH',
    'params.sound': 'SOUND',
    'params.keys': 'KEYBOARD',
    'params.keys.arrows': 'ARROWS',
    'params.keys.zqsd': 'ZQSD',
    'params.on': 'ON',
    'params.off': 'OFF',
    'params.back': 'BACK',
  },
};

const LANG_KEY = 'deflect.lang';
let current: Lang | null = null;

/** Langue active : choix persisté, sinon langue du navigateur, sinon FR. */
export function getLang(): Lang {
  if (current) return current;
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'fr' || stored === 'en') return stored;
  } catch {
    /* stockage indisponible (tests Node, navigation privée) */
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')) return 'en';
  } catch {
    /* pas de navigator */
  }
  return 'fr';
}

/** Change la langue active et la persiste. */
export function setLang(lang: Lang): void {
  current = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* stockage indisponible : la langue reste en mémoire pour la session */
  }
}

/** Traduit une clé, avec remplacement des placeholders {nom}. */
export function t(key: string, params?: Record<string, string | number>): string {
  const table = STRINGS[getLang()];
  let s = table[key] ?? STRINGS.fr[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}
