// Vérification automatisée des vies du noyau (Playwright + Firefox headless).
// Usage : node scripts/health-check.mjs [URL]  (défaut http://localhost:5173)
// Scénario : démarrage → perte d'1 vie sans game over (invulnérabilité
// active) → game over à 0 vie → écran de fin → REJOUER remet 3 vies.
// La souris reste immobile : les projectiles atteignent le noyau.
import { firefox } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = process.argv[2] ?? 'http://localhost:5173';
const OUT = 'reports';
mkdirSync(OUT, { recursive: true });

const report = { consoleErrors: [], pageErrors: [], steps: [] };
const note = (step, ok, detail) => {
  report.steps.push({ step, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? ` — ${detail}` : ''}`);
};

const browser = await firefox.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
page.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(m.text()));
page.on('pageerror', (e) => report.pageErrors.push(String(e)));

try {
  await page.goto(URL);
  await page.waitForFunction(() => window.__deflect?.game?.isRunning, { timeout: 20000 });
  const scene = () => page.evaluate(() => window.__deflect?.game?.scene?.getScene('deflect') ?? null);

  // 1. Écran de départ.
  const s0 = await scene();
  note('écran de départ', s0?.phase === 'start', `phase=${s0?.phase}`);

  // 2. Lancer une partie à la souris.
  const box = await page.locator('#game canvas').boundingBox();
  const sx = box.width / 800;
  // Clic par libellé (robuste au layout) : JOUER · SOURIS / PLAY · MOUSE.
  await page.evaluate(() => {
    const s = window.__deflect.game.scene.getScene('deflect');
    const btn = s.startScreen.list
      .filter((o) => o.type === 'Container')
      .find((b) => /JOUER|PLAY/i.test(b.list[1].text));
    btn.emit('pointerdown');
  });
  await page.waitForTimeout(600);
  const s1 = await scene();
  note(
    'partie lancée : 3 vies',
    s1?.phase === 'playing' && s1?.state?.lives === 3,
    `phase=${s1?.phase} lives=${s1?.state?.lives}`,
  );

  // 3. Premier dégât : 1 vie perdue, pas de game over, invulnérabilité active.
  //    Grâce de 2 s + vol du premier projectile (~5 s) → premier impact vers 7-9 s.
  let damaged = false;
  try {
    await page.waitForFunction(
      () => {
        const s = window.__deflect?.game?.scene?.getScene('deflect');
        return s && s.phase === 'playing' && s.state.lives < 3;
      },
      { timeout: 30000 },
    );
    const s2 = await scene();
    note(
      'premier dégât : 2 vies restantes, partie en cours, invulnérabilité',
      s2?.state?.lives === 2 && s2?.phase === 'playing' && s2?.state?.invulnerable > 0,
      `lives=${s2?.state?.lives} phase=${s2?.phase} invuln=${s2?.state?.invulnerable?.toFixed(2)}`,
    );
    damaged = true;
  } catch {
    note('premier dégât : 2 vies restantes', false, 'aucun dégât observé sous 30 s');
  }

  if (damaged) {
    // 4. L'invulnérabilité expire et redevient 0 sans game over prématuré.
    await page.waitForFunction(
      () => {
        const s = window.__deflect?.game?.scene?.getScene('deflect');
        return s && s.state.invulnerable === 0 && s.phase === 'playing';
      },
      { timeout: 10000 },
    );
    const s3 = await scene();
    note('invulnérabilité expirée sans game over', s3?.phase === 'playing' && s3?.state?.lives === 2);
  }

  // 5. Game over à 0 vie + écran de fin.
  await page.waitForFunction(
    () => window.__deflect?.game?.scene?.getScene('deflect')?.phase === 'gameover',
    { timeout: 60000 },
  );
  const s4 = await scene();
  note(
    'game over à 0 vie',
    s4?.state?.lives === 0 && s4?.state?.gameOver === true,
    `lives=${s4?.state?.lives} score=${s4?.state?.score} survie=${s4?.state?.elapsed?.toFixed(1)}s`,
  );
  await page.waitForTimeout(1400); // transition animée vers l'écran de fin
  await page.screenshot({ path: `${OUT}/health-gameover.png` });

  // 6. REJOUER : état complet réinitialisé.
  // Clic par libellé : REJOUER / PLAY AGAIN.
  await page.evaluate(() => {
    const s = window.__deflect.game.scene.getScene('deflect');
    const btn = s.overScreen.list
      .filter((o) => o.type === 'Container')
      .find((b) => /REJOUER|PLAY AGAIN/i.test(b.list[1].text));
    btn.emit('pointerdown');
  });
  await page.waitForTimeout(700);
  const s5 = await scene();
  note(
    'rejouer : 3 vies, score 0, partie en cours',
    s5?.phase === 'playing' && s5?.state?.lives === 3 && s5?.state?.score === 0 && s5?.state?.invulnerable === 0,
    `lives=${s5?.state?.lives} score=${s5?.state?.score} elapsed=${s5?.state?.elapsed?.toFixed(2)}`,
  );
} catch (err) {
  report.steps.push({ step: 'erreur inattendue', ok: false, detail: String(err) });
  console.log('ERREUR', String(err));
}

await browser.close();
writeFileSync(`${OUT}/health-report.json`, JSON.stringify(report, null, 2));
const failed = report.steps.filter((s) => !s.ok).length;
console.log(`\n${report.steps.length - failed}/${report.steps.length} étapes OK, ${report.consoleErrors.length + report.pageErrors.length} erreur(s) de page`);
