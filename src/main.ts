// Point d'entrée navigateur : charge les polices puis démarre la scène Phaser.
// Le moteur reste pur — l'UI lit son état, les contrôles envoient des Command.
import Phaser from 'phaser';
import { DeflectScene } from './ui/game';
import { PALETTE } from './ui/palette';

async function boot(): Promise<void> {
  // Attendre les polices (Orbitron / Space Grotesk) pour éviter les textes
  // rendus en fallback puis figés dans des textures.
  try {
    await Promise.all([
      document.fonts.load('700 64px Orbitron'),
      document.fonts.load('700 26px "Space Grotesk"'),
      document.fonts.load('400 15px "Space Grotesk"'),
    ]);
    await document.fonts.ready;
  } catch {
    /* polices absentes : rendu en sans-serif système */
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    // Plein écran : le canvas couvre toute la fenêtre (pas de forme carrée).
    // Chaque partie est créée avec les dimensions courantes de la fenêtre :
    // le monde du moteur devient rectangulaire, comme l'écran.
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: PALETTE.background,
    // Capture fiable du canvas (tests automatisés, captures d'écran).
    preserveDrawingBuffer: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    scene: [DeflectScene],
  });

  // Handle d'inspection pour les tests automatisés (FPS, état interne).
  (window as unknown as Record<string, unknown>).__deflect = { game };
}

void boot();
