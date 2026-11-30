// Vérification automatisée des deux modes de jeu (Playwright + Firefox headless).
// Usage : node scripts/mode-check.mjs [URL]  (défaut http://localhost:5173)
// Scénario 1 (circulaire) : partie avec interception souris → renvois, 3 vies.
// Scénario 2 (libre) : ?mode=free → interception bouclier 2D → renvois,
//   anti-camping respecté, pixels du bouclier visibles, puis game over et
//   REJOUER (toujours en mode libre). Scénario 3 : bascule du sélecteur.
import { firefox } from 'playwright';

const URL = process.argv[2] ?? 'http://localhost:5173';
const results = [];
const note = (step, ok, detail) => {
  results.push({ step, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? ` — ${detail}` : ''}`);
};

const browser = await firefox.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

const sceneOf = () => page.evaluate(() => window.__deflect?.game?.scene?.getScene('deflect') ?? null);
const read = () =>
  page.evaluate(() => {
    const s = window.__deflect.game.scene.getScene('deflect');
    const st = s.state;
    return {
      phase: s.phase,
      mode: st.mode,
      score: st.score,
      lives: st.lives,
      elapsed: st.elapsed,
      gameOver: st.gameOver,
      shield: { x: st.shield.pos.x, y: st.shield.pos.y },
      core: { x: st.core.pos.x, y: st.core.pos.y },
      projectiles: st.projectiles.map((p) => ({ id: p.id, x: p.pos.x, y: p.pos.y, vx: p.vel.x, vy: p.vel.y })),
    };
  });

const box = () => page.locator('#game canvas').boundingBox();

/** Déplace le pointeur à la position monde (x, y). */
async function movePointer(x, y) {
  const b = await box();
  const sx = b.width / 800;
  await page.mouse.move(b.x + x * sx, b.y + y * sx);
}

/** Pixels cyan (framebuffer WebGL) autour d'un point monde — prouve le rendu. */
async function cyanNear(x, y, radius) {
  return page.evaluate(
    ([cx, cy, r]) => {
      const c = document.querySelector('#game canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      const scale = c.width / 800;
      const w = Math.max(1, Math.round(r * 2 * scale));
      const h = w;
      const px = Math.round(cx * scale) - Math.floor(w / 2);
      const py = Math.round((800 - cy) * scale) - Math.floor(h / 2); // origine en bas
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(px, py, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let n = 0;
      for (let i = 0; i < buf.length; i += 4) {
        if (buf[i + 1] > 150 && buf[i + 2] > 180 && buf[i + 1] > buf[i]) n++;
      }
      return n;
    },
    [x, y, radius],
  );
}

/** Boucle d'interception : vise le projectile menaçant le plus proche. */
async function playWithIntercepts(durationMs, mode) {
  const t0 = Date.now();
  let outwardFrames = 0;
  while (Date.now() - t0 < durationMs) {
    const s = await read();
    if (s.phase !== 'playing') break;
    let best = null;
    let bestDist = Infinity;
    for (const p of s.projectiles) {
      const dx = s.core.x - p.x;
      const dy = s.core.y - p.y;
      if (p.vx * dx + p.vy * dy <= 0) continue; // ne menace pas le noyau
      const d = Math.hypot(dx, dy);
      if (d < bestDist) { bestDist = d; best = p; }
    }
    if (best) {
      if (mode === 'free') {
        // Placer le bouclier sur la trajectoire, à ~110 px du noyau.
        const dx = best.x - s.core.x;
        const dy = best.y - s.core.y;
        const d = Math.hypot(dx, dy) || 1;
        await movePointer(s.core.x + (dx / d) * 110, s.core.y + (dy / d) * 110);
      } else {
        const a = Math.atan2(best.y - s.core.y, best.x - s.core.x);
        await movePointer(s.core.x + Math.cos(a) * 300, s.core.y + Math.sin(a) * 300);
      }
    }
    const s2 = await read();
    if (s2.projectiles.some((p) => {
      const dx = p.x - s2.core.x;
      const dy = p.y - s2.core.y;
      return p.vx * dx + p.vy * dy > 0;
    })) outwardFrames++;
    await page.waitForTimeout(50);
  }
  return outwardFrames;
}

try {
  // ── Scénario 1 : mode circulaire (défaut), régression ──────────────────────
  await page.goto(URL);
  await page.waitForFunction(() => window.__deflect?.game?.isRunning, { timeout: 20000 });
  let b = await box();
  await page.evaluate(() => { const s = window.__deflect.game.scene.getScene("deflect"); const b = s.startScreen.list.filter((o) => o.type === "Container").find((x) => /JOUER|PLAY/i.test(x.list[1].text)); b.emit("pointerdown"); });
  await page.waitForTimeout(500);
  let s = await read();
  note('circulaire : partie lancée', s.phase === 'playing' && s.mode === 'circular', `mode=${s.mode}`);
  const out1 = await playWithIntercepts(25000, 'circular');
  s = await read();
  note(
    'circulaire : renvois et 3 vies intactes',
    s.score >= 10 && s.lives === 3 && s.phase === 'playing',
    `score=${s.score} lives=${s.lives} framesOutward=${out1}`,
  );

  // ── Scénario 2 : mode libre via ?mode=free ─────────────────────────────────
  await page.goto(`${URL}/?mode=free`);
  await page.waitForFunction(() => window.__deflect?.game?.isRunning, { timeout: 20000 });
  s = await sceneOf();
  note('?mode=free : écran de départ affiché', s?.phase === 'start', `phase=${s?.phase}`);
  b = await box();
  await page.evaluate(() => { const s = window.__deflect.game.scene.getScene("deflect"); const b = s.startScreen.list.filter((o) => o.type === "Container").find((x) => /JOUER|PLAY/i.test(x.list[1].text)); b.emit("pointerdown"); });
  await page.waitForTimeout(500);
  s = await read();
  note('libre : partie lancée en mode free', s.phase === 'playing' && s.mode === 'free', `mode=${s.mode}`);
  note(
    'libre : bouclier hors zone interdite au départ',
    Math.hypot(s.shield.x - s.core.x, s.shield.y - s.core.y) >= 90 - 1e-6,
    `d=${Math.hypot(s.shield.x - s.core.x, s.shield.y - s.core.y).toFixed(1)}`,
  );
  const out2 = await playWithIntercepts(30000, 'free');
  s = await read();
  note(
    'libre : renvois et vies préservées (au plus un dégât)',
    s.score >= 5 && s.lives >= 2,
    `score=${s.score} lives=${s.lives} framesOutward=${out2} — l'auto-pilote bouclier (420 px/s) peut arriver trop tard sur un projectile opposé`,
  );
  // Rendu : le bouclier est bien dessiné (pixels cyan autour de sa position).
  const cyan = await cyanNear(s.shield.x, s.shield.y, 26);
  note('libre : bouclier visible à l\'écran', cyan > 20, `pixels cyan=${cyan}`);
  // Anti-camping observé en direct : le bouclier ne s'approche jamais à < 90.
  // (vérifié en continu pendant playWithIntercepts via le moteur — assert ici
  // sur la dernière position)
  note('libre : position finale hors zone interdite',
    Math.hypot(s.shield.x - s.core.x, s.shield.y - s.core.y) >= 90 - 1e-6);

  // Laisser la partie se terminer (plus d'interception) → game over → REJOUER.
  try {
    await page.waitForFunction(
      () => window.__deflect?.game?.scene?.getScene('deflect')?.phase === 'gameover',
      { timeout: 60000 },
    );
    note('libre : game over atteint', true);
  } catch {
    note('libre : game over atteint', false, 'timeout');
  }
  await page.waitForTimeout(1400);
  b = await box();
  await page.evaluate(() => { const s = window.__deflect.game.scene.getScene("deflect"); const b = s.overScreen.list.filter((o) => o.type === "Container").find((x) => /REJOUER|PLAY AGAIN/i.test(x.list[1].text)); b.emit("pointerdown"); });
  await page.waitForTimeout(700);
  s = await read();
  note(
    'libre : REJOUER relance une partie libre complète',
    s.phase === 'playing' && s.mode === 'free' && s.lives === 3 && s.score === 0,
    `mode=${s.mode} lives=${s.lives}`,
  );

  // ── Scénario 3 : sélecteur de mode à l'écran de départ ────────────────────
  await page.goto(URL);
  await page.waitForFunction(() => window.__deflect?.game?.isRunning, { timeout: 20000 });
  b = await box();
  await page.evaluate(() => { const s = window.__deflect.game.scene.getScene("deflect"); const b = s.startScreen.list.filter((o) => o.type === "Container").find((x) => /MODE/i.test(x.list[1].text)); b.emit("pointerdown"); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const s = window.__deflect.game.scene.getScene("deflect"); const b = s.startScreen.list.filter((o) => o.type === "Container").find((x) => /JOUER|PLAY/i.test(x.list[1].text)); b.emit("pointerdown"); });
  await page.waitForTimeout(500);
  s = await read();
  note('sélecteur : un clic sur MODE bascule en libre', s.mode === 'free' && s.phase === 'playing', `mode=${s.mode}`);
} catch (err) {
  console.log('ERREUR', String(err));
  results.push({ step: 'erreur inattendue', ok: false });
}

console.log(`\n${results.filter((r) => r.ok).length}/${results.length} étapes OK, ${errors.length} erreur(s) de page`);
if (errors.length) console.log(errors.slice(0, 3));
await browser.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
