// Assets procéduraux : toutes les textures sont générées une fois par taille
// de monde (mise en cache), puis réutilisées — aucun rendu coûteux par frame.
// Rendu par couches concentriques pour simuler des dégradés radiaux.
import Phaser from 'phaser';
import { PADDLE_DISTANCE, WORLD_SIZE } from '../engine';
import { PALETTE } from './palette';

/** Dégradé radial par empilement de disques : alpha accumulé vers le centre. */
function radialGradient(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  color: number,
  maxAlpha: number,
  rings: number,
): void {
  for (let i = rings; i >= 1; i--) {
    g.fillStyle(color, maxAlpha / rings);
    g.fillCircle(cx, cy, (i / rings) * radius);
  }
}

/**
 * Génère les textures une fois pour une taille de monde donnée.
 * Les textures dépendant du monde (fond, grille, anneaux) sont suffixées par
 * la taille (`bg-glow@1280x720`) ; les halos/petites textures gardent une clé fixe.
 */
export function buildTextures(scene: Phaser.Scene, w: number = WORLD_SIZE, h: number = WORLD_SIZE): void {
  const cx = w / 2;
  const cy = h / 2;
  const key = (name: string) => `${name}@${w}x${h}`;

  // Halo doux blanc (teinté au runtime) — atmosphère, glows.
  let g = scene.make.graphics({ x: 0, y: 0 }, false);
  radialGradient(g, 128, 128, 128, 0xffffff, 1, 40);
  g.generateTexture('glow', 256, 256);
  g.destroy();

  // Orbe énergétique (projectile) : centre dense + halo.
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  radialGradient(g, 32, 32, 32, 0xffffff, 0.5, 24);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(32, 32, 7);
  g.generateTexture('orb', 64, 64);
  g.destroy();

  // Particule : point lumineux doux.
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  radialGradient(g, 8, 8, 8, 0xffffff, 1, 12);
  g.generateTexture('particle', 16, 16);
  g.destroy();

  // Onde de choc : anneau fin blanc (teinté au runtime).
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.lineStyle(6, 0xffffff, 1);
  g.strokeCircle(48, 48, 44);
  g.generateTexture('shock', 96, 96);
  g.destroy();

  // Icônes de powerups (blanches, teintées au runtime selon le type) :
  // shield = anneau + cœur, nova = étoile à 4 branches, slow = sablier.
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.lineStyle(5, 0xffffff, 1);
  g.strokeCircle(24, 24, 15);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(24, 24, 5);
  g.generateTexture('pu-shield', 48, 48);
  g.destroy();

  g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffffff, 1);
  g.fillTriangle(24, 4, 44, 24, 4, 24);
  g.fillTriangle(24, 44, 4, 24, 44, 24);
  g.generateTexture('pu-nova', 48, 48);
  g.destroy();

  g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffffff, 1);
  g.fillTriangle(10, 8, 38, 8, 24, 24);
  g.fillTriangle(10, 40, 38, 40, 24, 24);
  g.generateTexture('pu-slow', 48, 48);
  g.destroy();

  // Champ d'étoiles subtil (statique, généré aléatoirement une fois).
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (let i = 0; i < 160; i++) {
    const s = Math.random() < 0.85 ? 1 : 2;
    g.fillStyle(0xe6f8ff, 0.12 + Math.random() * 0.5);
    g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  g.generateTexture(key('starfield'), w, h);
  g.destroy();

  // Dégradé radial discret du fond, centré sur le noyau.
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  radialGradient(g, cx, cy, Math.max(w, h) / 2, PALETTE.atmosphereHex, 0.5, 28);
  g.generateTexture(key('bg-glow'), w, h);
  g.destroy();

  // Grille futuriste très peu opaque.
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.lineStyle(1, 0x81a6bb, 0.06);
  for (let p = 0; p <= w; p += w / 10) g.lineBetween(p, 0, p, h);
  for (let p = 0; p <= h; p += h / 10) g.lineBetween(0, p, w, p);
  g.generateTexture(key('grid'), w, h);
  g.destroy();

  // Anneaux concentriques autour du noyau (repères de distance).
  g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (const radius of [PADDLE_DISTANCE, 200, 280, 352]) {
    g.lineStyle(1, PALETTE.core, radius === PADDLE_DISTANCE ? 0.16 : 0.09);
    g.strokeCircle(cx, cy, radius);
  }
  g.generateTexture(key('rings'), w, h);
  g.destroy();
}
