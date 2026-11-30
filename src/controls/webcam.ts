// Contrôle webcam : MediaPipe HandLandmarker traduit la position de la main en
// commande moteur, exactement comme mouse.ts. Même interface, mêmes Command ;
// le moteur (`src/engine`) n'est jamais touché et reste pur et déterministe.
//
// - Partie pure (haut du fichier) : conversion main → angle, testée sans caméra.
// - Partie runtime (bas) : WebcamController gère caméra + modèle + vignette.
//   Le paquet @mediapipe/tasks-vision est importé dynamiquement pour que les
//   tests (environnement Node) ne chargent jamais le bundle navigateur.
import type { Command, GameState } from '../engine';
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';

/** Point normalisé [0,1] dans l'image webcam (x vers la droite, y vers le bas). */
export interface HandPoint {
  x: number;
  y: number;
}

// ── Partie pure : position de la main → angle de raquette (sans caméra) ─────

/**
 * Centre de la paume : moyenne du poignet (0) et des MCP des quatre doigts
 * (5, 9, 13, 17) — plus stable que le poignet seul.
 */
export function palmCenter(landmarks: readonly NormalizedLandmark[]): HandPoint {
  const idx = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const i of idx) {
    x += landmarks[i].x;
    y += landmarks[i].y;
  }
  return { x: x / idx.length, y: y / idx.length };
}

/**
 * Angle de raquette visé par la main, relativement au centre de l'image (le
 * noyau). L'axe horizontal est inversé pour un effet miroir : la main à
 * droite du joueur apparaît à gauche de l'image brute, et pilote la droite
 * du jeu. Convention moteur : atan2(dy, dx), x droite, y bas.
 */
export function handToPaddleAngle(state: GameState, hand: HandPoint): number {
  const px = (1 - hand.x) * state.world.width;
  const py = hand.y * state.world.height;
  return Math.atan2(py - state.core.pos.y, px - state.core.pos.x);
}

/** Commande envoyée au moteur : viser la position de la main. */
export function webcamCommand(state: GameState, hand: HandPoint): Command {
  return { paddleAngle: handToPaddleAngle(state, hand) };
}

/**
 * Mode « Bouclier libre » : la main pilote une position 2D dans l'arène.
 * Même miroir horizontal que handToPaddleAngle. L'anti-camping et la limite
 * de vitesse restent la responsabilité du moteur.
 */
export function handToShieldTarget(state: GameState, hand: HandPoint): { x: number; y: number } {
  return { x: (1 - hand.x) * state.world.width, y: hand.y * state.world.height };
}

/** Commande « Bouclier libre » : viser la position de la main. */
export function webcamFreeCommand(state: GameState, hand: HandPoint): Command {
  return { shieldTarget: handToShieldTarget(state, hand) };
}

// ── Partie runtime : caméra + HandLandmarker + vignette ─────────────────────

// CDN épinglés sur la version installée du paquet npm (voir ASSETS.md).
const TASKS_VISION_VERSION = '1.2.3';
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export type WebcamStatus = 'starting' | 'ok' | 'error';

export class WebcamController {
  status: WebcamStatus = 'starting';
  /** Main détectée sur la dernière frame analysée (pour la vignette). */
  handDetected = false;

  private landmarker: HandLandmarker | null = null;
  private readonly video: HTMLVideoElement;
  private lastHand: HandPoint | null = null;
  private lastVideoTime = -1;
  private lastSampleTime = 0;
  private rafId = 0;
  private vignette: HTMLDivElement | null = null;

  private constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  /**
   * Demande la caméra puis charge le modèle MediaPipe.
   * Lève une Error si la caméra est refusée/absente ou le modèle non chargeable.
   */
  static async create(): Promise<WebcamController> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('caméra indisponible (contexte non sécurisé ?)');
    }
    // Délai borné : certains environnements (headless, permission qui pend)
    // ne rejettent jamais getUserMedia — sans timeout, le fallback ne se déclencherait pas.
    const gum = navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30, max: 30 } },
      audio: false,
    });
    let stream: MediaStream;
    try {
      stream = await Promise.race([
        gum,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('délai dépassé')), 8000)),
      ]);
    } catch {
      // La permission peut arriver après le délai : on stoppe les pistes au cas où.
      void gum.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
      throw new Error('caméra refusée, absente ou délai dépassé');
    }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      WebcamController.stopStream(video);
      throw new Error('lecture du flux webcam impossible');
    }
    const controller = new WebcamController(video);
    try {
      const { FilesetResolver, HandLandmarker: HL } = await import('@mediapipe/tasks-vision');
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
      // GPU d'abord (latence), CPU en repli (machines sans WebGL).
      let landmarker: HandLandmarker | null = null;
      for (const delegate of ['GPU', 'CPU'] as const) {
        try {
          landmarker = await HL.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate },
            runningMode: 'VIDEO',
            numHands: 1,
          });
          break;
        } catch {
          landmarker = null;
        }
      }
      if (!landmarker) throw new Error('HandLandmarker non créé');
      controller.landmarker = landmarker;
    } catch (err) {
      WebcamController.stopStream(video);
      throw err instanceof Error ? err : new Error('modèle MediaPipe non chargeable');
    }
    controller.status = 'ok';
    controller.startLoop();
    return controller;
  }

  /** Dernière commande connue : main détectée → angle visé, sinon {} (la raquette reste). */
  getCommand(state: GameState): Command {
    if (!this.lastHand) return {};
    return state.mode === 'free'
      ? webcamFreeCommand(state, this.lastHand)
      : webcamCommand(state, this.lastHand);
  }

  /** Vignette du flux webcam dans le coin inférieur droit (miroir, comme le contrôle). */
  attachVignette(): void {
    if (this.vignette) return;
    const box = document.createElement('div');
    Object.assign(box.style, {
      position: 'fixed',
      right: '12px',
      bottom: '12px',
      width: '176px',
      height: '132px',
      border: '2px solid #22dfff',
      borderRadius: '10px',
      overflow: 'hidden',
      background: '#050811',
      boxShadow: '0 0 18px rgba(34, 223, 255, 0.35)',
      pointerEvents: 'none',
      zIndex: '10',
    } satisfies Partial<CSSStyleDeclaration>);
    Object.assign(this.video.style, {
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      transform: 'scaleX(-1)', // effet miroir, identique à l'inversion du contrôle
    } satisfies Partial<CSSStyleDeclaration>);
    const label = document.createElement('span');
    label.textContent = 'WEBCAM';
    Object.assign(label.style, {
      position: 'absolute',
      left: '6px',
      top: '4px',
      font: '700 10px "Space Grotesk", sans-serif',
      color: '#e6f8ff',
      textShadow: '0 0 6px #22dfff',
      letterSpacing: '1px',
    } satisfies Partial<CSSStyleDeclaration>);
    box.append(this.video, label);
    document.body.appendChild(box);
    this.vignette = box;
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.landmarker?.close();
    this.landmarker = null;
    WebcamController.stopStream(this.video);
    this.vignette?.remove();
    this.vignette = null;
  }

  private static stopStream(video: HTMLVideoElement): void {
    const src = video.srcObject;
    if (src instanceof MediaStream) for (const t of src.getTracks()) t.stop();
    video.srcObject = null;
  }

  /** Boucle d'inférence : met à jour lastHand + l'état visuel de la vignette. */
  private startLoop(): void {
    const tick = () => {
      // Une caméra à 30 FPS fournit souvent la même image sur deux frames de
      // rendu. Éviter une seconde inférence libère du temps pour Phaser.
      if (this.landmarker && this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
        this.lastVideoTime = this.video.currentTime;
        try {
          const result = this.landmarker.detectForVideo(this.video, performance.now());
          const hand = result.landmarks?.[0];
          this.handDetected = Boolean(hand);
          if (hand) {
            const next = palmCenter(hand);
            const now = performance.now();
            const dt = this.lastSampleTime ? Math.min((now - this.lastSampleTime) / 1000, 0.1) : 1 / 30;
            const movement = this.lastHand ? Math.hypot(next.x - this.lastHand.x, next.y - this.lastHand.y) : 1;
            // Petites variations : stabiliser. Grand mouvement : suivre vite.
            const response = movement > 0.04 ? 0.025 : 0.07;
            const alpha = 1 - Math.exp(-dt / response);
            this.lastHand = this.lastHand
              ? { x: this.lastHand.x + (next.x - this.lastHand.x) * alpha,
                  y: this.lastHand.y + (next.y - this.lastHand.y) * alpha }
              : next;
            this.lastSampleTime = now;
          } else {
            this.lastHand = null;
            this.lastSampleTime = 0;
          }
        } catch {
          this.handDetected = false;
          this.lastHand = null;
          this.lastSampleTime = 0;
        }
      }
      // Bordure verte quand la main est détectée, rouge sinon.
      if (this.vignette) {
        this.vignette.style.borderColor = this.handDetected ? '#61ffd2' : '#ff436d';
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
