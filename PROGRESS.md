# PROGRESS — Feuille de route DEFLECT

Document de suivi commun du groupe. Statuts mis à jour à chaque intervention,
uniquement sur preuve (test, exécution, code présent dans le dépôt).

## Résumé

- **Version actuelle** : `v0.1` jouable **+ rework visuel v0.2 « Neon Cyber /
  Cosmic Energy »** **+ contrôle webcam** (MediaPipe + fallback souris)
  **+ vies du noyau (3), invulnérabilité et difficulté progressive** (v0.3,
  fusionnée) **+ mode « Bouclier libre »** (v0.4, fusionnée). En cours sur la
  branche **`feat/difficulty`** (non fusionnée) : **niveaux de difficulté
  (3 niveaux au départ), i18n FR/EN avec écran paramètres, interface plein
  écran et boutons à taille automatique** (v0.5, voir ci-dessous).
- **Étape en cours** : validation humaine du mode bouclier libre (voir
  section v0.4) avant fusion, puis essais comparés des deux modes.
- **Prochaines actions prioritaires** :
  1. Relecture du bilan de `feat/free-shield-mode` par le groupe, puis
     fusion (pas de push sans accord).
  2. **Jouer aux deux modes à la souris puis à la webcam** : comparer le
     ressenti circulaire vs bouclier libre, ajuster `BALANCE.freeShield`
     (vitesse 420 px/s, zone interdite 90 px) si besoin — c'est l'objet de
     la décision D1.
  3. Étape 19 : lissage du suivi webcam + validation avec une vraie caméra
     (dans les deux modes).
  4. Étape 15 : packaging `vite build` pour partager le jeu facilement.
- **Blocages** : aucun technique. Point logistique : le push SSH échoue depuis
  l'environnement de travail (push possible en HTTPS, vérifié).

## Audit — ce qui est réellement fonctionnel

| Fonctionnalité | Statut | Preuve (exécutée, pas déduite du README) |
|---|---|---|
| Moteur (état, spawn, collisions, rebond, score, game over) | Fonctionnel | 16 tests Vitest, `npm test` |
| Vies du noyau (3), dégât unitaire, invulnérabilité 1,5 s, game over à 0 vie | **Fonctionnel** (branche `feat/health-and-difficulty`) | `src/engine/__tests__/health.test.ts` (7 tests) ; règles dans le moteur, identiques souris/webcam/CLI |
| Difficulté progressive (grâce 2 s, vitesse 70→320 px/s, spawn 1,5→0,4 s sur 90 s, paramètres dans `balance.ts`) | **Fonctionnel** (branche `feat/health-and-difficulty`, fusionnée) | `src/engine/__tests__/difficulty.test.ts` (5 tests) ; ressenti **à valider avec des joueurs** |
| Mode « Bouclier libre » (2D, anti-camping, vitesse bornée) | **Fonctionnel** (branche `feat/free-shield-mode`) | `src/engine/__tests__/free-shield.test.ts` (12 tests) ; partie complète vérifiée en navigateur (`scripts/mode-check.mjs` 11/11) ; ressenti **à valider en vrai** |
| Déterminisme (même seed → même partie ; step 120 ≡ 2×60) | Fonctionnel | `src/engine/__tests__/engine.test.ts` |
| Difficulté croissante (vitesse ↑, intervalle ↓) | Fonctionnel | Test `difficulty` |
| CLI agent + session persistante | Fonctionnel | Boucle `reset → move 3 → step 120` exécutée : angle 3, elapsed 2 s, état conservé entre invocations ; 7 tests |
| Scène Phaser + serveur Vite | Fonctionnel (committé 3683a55) | `npm run dev` : Vite démarre, `/` et `/src/main.ts` servis (200). Rendu navigateur vérifié visuellement à faire par le groupe |
| Contrôle souris | **Fonctionnel** | `src/controls/mouse.ts` + 9 tests ; modules servis par Vite (200) |
| Contrôle webcam (MediaPipe HandLandmarker) | **Fonctionnel avec fallback souris** — reste à valider avec une vraie webcam | `src/controls/webcam.ts` + 11 tests (conversion main → angle, `npm test` 38/38) ; `npm run build` (tsc) vert ; `vite build` vert (bundle MediaPipe en chunk séparé) ; smoke headless Playwright : écran de départ avec les 2 boutons, `?control=webcam` pris en compte, caméra absente → repli souris + toast « Webcam indisponible… », 0 erreur console |
| Contrôle clavier réel | **Absent** | `keyboard.ts` = rotation automatique, pas une entrée joueur |
| Rendu du jeu (arène, projectiles, HUD) | **Fonctionnel** (v0.2-rework : rendu procédural « Neon Cyber ») | `scripts/visual-check.mjs` exit 0 : noyau, bouclier, projectiles, HUD et écrans vérifiés par lecture du framebuffer ; assets procéduraux, voir `ASSETS.md` |
| Écran de fin / recommencer | **Fonctionnel** | Overlay + clic/Espace → `startGame()` |
| Meilleur score persistant | **Fonctionnel** (hors moteur, `localStorage`) | `BEST_KEY` dans `src/ui/game.ts`, HUD « RECORD » mis à jour au game over |
| Niveaux de difficulté (FACILE/NORMAL/DIFFICILE au départ, `state.level`, CLI `reset … [niveau]`) | **Fonctionnel** (branche `feat/difficulty`) | 6 tests dans `difficulty.test.ts` ; smoke headless : `selectLevel(3)` → `state.level = 3`, HUD « NIVEAU 3 » |
| Plein écran rectangulaire (monde = taille fenêtre) + boutons taille auto/espacés | **Fonctionnel** (branche `feat/difficulty`) | smoke 1280×720 : `state.world={1280,720}`, canvas plein écran, resize → pause + zoom cover ; tous les boutons `btnW ≥ txtW` ; `visual-check.mjs` exit 0 (viewport 800×800) |
| Pause (Échap/P), bouton MENU en fin de partie, son ON/OFF en paramètres | **Fonctionnel** (branche `feat/difficulty`) | smoke headless : ESC → paused/reprise, MENU → retour écran départ, `deflect.sound` persisté et `isSoundEnabled()` à jour |
| Langues FR/EN (écran paramètres, `localStorage`) | **Fonctionnel** (branche `feat/difficulty`) | 5 tests `src/ui/__tests__/i18n.test.ts` ; smoke headless : `selectLang('en')` → HUD et écrans en anglais, `deflect.lang=en` persisté |

Vérifié le commit `67cea3d` sur `feat/architecture-base` : moteur + tests + CLI
committés ; la tranche Phaser/Vite est en working tree, non committée.

## Règles de progression

- Chaque version intermédiaire doit rester **jouable de bout en bout**.
- Le moteur (`src/engine/`) reste **pur** : pas de rendu, pas d'entrée, pas de
  stockage. UI et contrôles ne font que lire l'état et envoyer des `Command`.
- Pas de refactorisation ni d'architecture superflue : petit pas, testé, jouable.

## Versions et étapes

Légende — Priorité : 🔴 haute · 🟠 moyenne · ⚪ exploratoire.
Statut : `TODO` · `IN PROGRESS` · `DONE` · `BLOCKED`.

### v0.0 — Prototype moteur + CLI (terminée)

**1. Moteur minimal** — 🔴 — `DONE`
- Objectif : simulation complète sans rendu (noyau, raquette sur arc,
  projectiles, collisions, rebond, score, game over, difficulté).
- Tâches : état + types, RNG seedé, spawner, `step()` pas à pas, collisions.
- Dépendances : aucune.
- Validation : `npm test` vert ; simulation d'une partie via CLI sans crash.
- Preuve : commit `e1c6655` (base) + tests `67cea3d`.

**2. CLI agent à session persistante** — 🔴 — `DONE`
- Objectif : boucle agent `state → move → step → reset` entre invocations.
- Tâches : sérialisation JSON atomique, validation au chargement, angle cible
  appliqué par le moteur (aujourd'hui instantané — le plafond `PADDLE_SPEED`
  a été retiré à la demande du groupe après le rework visuel).
- Dépendances : étape 1.
- Validation : 7 tests de session + boucle manuelle exécutée (angle 3 atteint,
  `elapsed` cumulé à travers les invocations).

**3. Couverture de tests moteur + session** — 🔴 — `DONE`
- Objectif : protéger le déterminisme et la persistance par des tests.
- Tâches : `src/engine/__tests__/engine.test.ts` (9),
  `src/controls/__tests__/cli.test.ts` (7).
- Dépendances : étapes 1-2.
- Validation : `npm test` → 16/16.
- Preuve : commit `67cea3d`.

**4. Socle Phaser/Vite + scène vide** — 🔴 — `DONE` (à committer)
- Objectif : `npm run dev` démarre une page avec une scène Phaser vide 800×800.
- Tâches : `index.html`, bootstrap `Phaser.Game` dans `src/main.ts`,
  `DeflectScene` vide dans `src/ui/game.ts`, script `dev` → Vite, deps
  `phaser@4.2.1` / `vite@5.4.21`.
- Dépendances : aucune (parallèle aux étapes 1-3).
- Validation : `npm run dev` sert la page et les modules (200) ; `npm run build`
  vert ; ouverture navigateur à confirmer par le groupe.
- Statut : fonctionnel et vérifié, **5 fichiers non committés**.

### v0.1 — Première version jouable (priorité actuelle)

**5. Contrôle souris** — 🔴 — `DONE`
- Objectif : la raquette suit la souris, de façon fluide.
- Tâches : `src/controls/mouse.ts` — convertir la position du pointeur en angle
  cible → `Command { paddleAngle }` ; brancher dans la scène.
- Dépendances : étape 4 (committée).
- Avancement : module pur posé (aucune dépendance Phaser, testable) ; scène
  avance le moteur à pas fixe (1/60 s, accumulateur) avec la commande du
  pointeur ; texte de débogage temporaire (angle/score/game over) pour valider
  sans le rendu de l'étape 6. `keyboard.ts` (rotation auto) reste hors chemin
  d'exécution — décision D5 toujours ouverte.
- Validation : 9 tests (`src/controls/__tests__/mouse.test.ts`) : angles
  cardinaux, indépendance à la distance, orientation instantanée (le plafond
  `PADDLE_SPEED` a été retiré depuis — voir v0.2-rework), cible atteinte,
  changement de cible en cours de route. `npm test`
  25/25, `npm run build` vert, modules servis par Vite (200).
- Reste : fluidité vérifiée en jeu au navigateur par le groupe, puis passage à
  `DONE`.

**6. Rendu de l'arène : noyau + raquette** — 🔴 — `DONE`
- Objectif : voir le noyau au centre et la raquette sur son arc.
- Tâches : dans `DeflectScene`, dessiner noyau et arc de raquette depuis
  l'état moteur (lecture seule) ; scène relie état → rendu chaque frame.
- Avancement : noyau sprite `public/assets/core.png` (planet2, dépôt officiel
  d'exemples Phaser, CC0, mise à l'échelle sur `CORE_RADIUS`) ; raquette en arc
  vectoriel (`Graphics.arc`, 12 px, cyan) synchronisée sur l'angle moteur.
- Dépendances : étape 4.
- Validation (faite) : `npm run build` vert, assets servis par Vite (200).
  Reste : conforme en jeu — position de l'angle vérifiée visuellement au
  navigateur avec l'étape 5, puis `DONE`.

**7. Rendu des projectiles + boucle pas-à-pas** — 🔴 — `DONE`
- Objectif : les projectiles apparaissent, volent, rebondissent ou éliminent le
  joueur — la partie complète se déroule à l'écran.
- Tâches : avance du moteur à pas fixe (1/60 s) depuis la boucle Phaser
  (accumulateur si nécessaire), sprites des projectiles synchronisés sur
  `state.projectiles`, gestion du `gameOver`.
- Avancement : accumulateur 1/60 s en place ; sprites `asteroid1-3.png` (CC0)
  synchronisés par id dans une Map (création/retrait au fil de l'état), seed
  incrémenté à chaque partie.
- Dépendances : étapes 5-6.
- Validation (faite) : build + modules servis (200). Reste : partie entière
  jouée sans la console au navigateur, rebonds visibles, `DONE`.

**8. HUD : score et temps** — 🔴 — `DONE`
- Objectif : feedback minimal du score et du temps survécu.
- Tâches : texte Phaser mis à jour depuis `state.score` / `state.elapsed`.
- Avancement : HUD texte en haut de l'arène (`Score N · Survie X s`).
- Dépendances : étape 7.
- Validation (faite) : build. Reste : score affiché = score moteur après
  renvois, vérifié en jeu, puis `DONE`.

**9. Écran de fin + recommencer** — 🔴 — `DONE`
- Objectif : fin lisible et redémarrage sans recharger la page.
- Tâches : overlay « GAME OVER + score » sur `gameOver`, bouton/touche restart
  qui recrée l'état (`createInitialState`) et relance la scène.
- Avancement : overlay sombre + score + survie + invite ; restart par clic ou
  Espace (`startGame()` recrée l'état et nettoie sprites/overlay).
- Dépendances : étapes 7-8.
- Validation (faite) : build. Reste : enchaîner 2 parties complètes sans
  recharger au navigateur, puis `DONE`.

**10. Validation v0.1** — 🔴 — `DONE` (parité moteur ↔ CLI prouvée ; ressenti humain restant à valider en vrai navigateur)
- Objectif : v0.1 déclarée jouable.
- Tâches : partie complète jouée par un humain (fluidité, difficulté
  ressentie), partie jouée par l'agent via CLI pour confirmer que le moteur
  est identique avec et sans UI ; marquer v0.1 dans ce fichier.
- Dépendances : étapes 5-9.
- Validation : les deux manières de jouer donnent la même simulation à seed
  et commandes égales. **Prouvé** : `cli/__tests__/deflect-cli.test.ts`
  (même seed 1, mêmes commandes `move`/`step` → état final identique en
  passant par le moteur directement et par `cli/deflect-cli.ts` en
  sous-processus ; `npm test`, 27 tests OK).

### v0.2-rework — Direction artistique « Neon Cyber / Cosmic Energy » (faite)

Relecture complète du rendu et de la fluidité, selon la spécification du groupe.
Toutes les briques sont vérifiées par `scripts/visual-check.mjs` (Firefox
headless, lecture directe du framebuffer WebGL) : phases start → playing →
gameover, 0 erreur console, souris suivie, arène/noyau/bouclier/projectiles
rendus, FPS mesurés. Reste : ressenti en vrai navigateur GPU.

- **R1. Diagnostic fluidité** — `DONE`. Causes trouvées : aucune
  interpolation sim/rendu, accumulateur non borné, rotation par frame (pas
  par seconde), setText à chaque frame, DPR ignoré.
- **R2. Boucle de rendu** — `DONE`. Pas fixe 1/60 s + accumulateur borné
  (max 5 pas/frame) + **interpolation** de l'angle raquette et des positions
  projectiles entre deux pas ; angle moteur continu (jamais normalisé) →
  aucune discontinuité ±π. HUD mis à jour seulement au changement de valeur.
- **R3. Arène** — `DONE`. Fond dégradé radial discret, champ d'étoiles avec
  parallaxe lente, grille peu opaque, anneaux concentriques (textures
  pré-calculées). Palette `src/ui/palette.ts` (#050811, #14283E, #22DFFF,
  #FF436D, #61FFD2, #E6F8FF, #81A6BB). Scène responsive (Scale.FIT).
- **R4. Noyau** — `DONE`. Sphère énergétique 100 % procédurale : halo
  cyan, centre blanc, pulsation douce, deux anneaux en rotation opposée,
  4 particules orbitales, effondrement animé au game over.
- **R5. Raquette** — `DONE`. Bouclier 4 couches de glow + centre lumineux +
  extrémités arrondies ; traînée proportionnelle à la vitesse angulaire ;
  flash à l'interception ; géométrie = zone de collision réelle.
- **R6. Projectiles** — `DONE`. Orbes énergétiques : centre blanc + halo,
  rouge #FF436D en menace, turquoise #61FFD2 après renvoi (détection
  purement visuelle par signe de vitesse radiale), traînées orientées.
- **R7. Effets d'interception** — `DONE`. Onde de choc, émission de
  particules, +1 flottant, pulsation du score, son de rebond synthétisé
  (WebAudio). Game over : explosion, screen shake, transition animée.
- **R8. HUD + écrans** — `DONE`. Titre DEFLECT (Orbitron), score, record
  (localStorage, hors moteur), temps, niveau, mode de contrôle ; écran de
  démarrage et écran de fin avec boutons modernes. Polices hébergées
  (voir `ASSETS.md`).
- **R9. Performance** — `DONE` (environnement headless). FPS moy. ~48-53 /
  min ~37 sous Firefox headless en **WebGL logiciel sans GPU** — au maximum
  de ce que cet environnement permet ; à confirmer ≈60 FPS sur machine
  réelle. Textures pré-calculées, aucune allocation lourde par frame.
  Bug réel trouvé et corrigé au passage : particules orbitales à NaN
  (signature `tweens.addCounter`).
- **R10. Raquette instantanée** — `DONE`, décision du groupe (game feel) :
  le plafond de vitesse angulaire (`PADDLE_SPEED`) est retiré du moteur —
  la raquette s'oriente instantanément vers la commande, raccourci angulaire
  conservé (angle brut continu). Constante et clamps supprimés, tests
  adaptés (26/26), `visual-check.mjs` exit 0.

### v0.2 — Boucle complète et finition

**11. Meilleur score persistant** — 🟠 — `TODO`
- Objectif : garder la meilleure partie d'une session à l'autre.
- Tâches : stockage côté UI (`localStorage`, **hors moteur**) ; affichage sur
  l'écran de fin.
- Dépendances : étape 9.
- Validation : meilleur score conservé après rechargement de page.

**12. Équilibrage de la difficulté** — 🟠 — `IN PROGRESS` (implémentation faite, ressenti à valider)
- Objectif : courbe agréable : facile au début, tendue ensuite.
- Tâches : ajuster `difficulty()` (vitesse, fréquence) après parties réelles ;
  éventuellement zone de sûreté au démarrage.
- Dépendances : étape 10.
- Avancement : **implémenté dans la section v0.3 (H3)** sur
  `feat/health-and-difficulty` — grâce de 2 s, rampe continue sans saut
  brutal, plafonds, paramètres regroupés dans `src/engine/balance.ts`.
- Reste : parties réelles par le groupe et les amis pour ajuster les
  constantes ; tests unitaires toujours verts (49/49, adapter les bornes si
  les constantes changent).

**13. Feedback visuel minimal** — 🟠 — `TODO`
- Objectif : lire le jeu sans réfléchir (impact, rebond, danger).
- Tâches : flash au renvoi, secousse/franche au noyau touché, direction des
  projectiles lisible.
- Dépendances : étape 9.
- Validation : ressenti validé en jeu ; aucun effet ne bloque la boucle.

**14. Fallback clavier (optionnel)** — 🟠 — `TODO`
- Objectif : jouer sans souris (et préfigurer le fallback webcam).
- Tâches : flèches/Q-D → rotation de la raquette via `Command`.
- Dépendances : étape 5.
- Validation : partie jouable uniquement au clavier.

**15. Packaging v0.2** — 🟠 — `TODO`
- Objectif : livrer v0.2 proprement.
- Tâches : `vite build` pour un bundle statique (script `build:ui`, sortie hors
  `dist/` de tsc ou distinguer), favicon/titre, README jouabilité mis à jour.
- Dépendances : étapes 10-12.
- Validation : le build statique fonctionne ouvert depuis un fichier/servi.

### v1.0 — Contrôle webcam (exploratoire)

**16. Spike MediaPipe Hands** — ⚪ — `TODO`
- Objectif : savoir **si** le suivi de main est jouable dans nos conditions
  (webcam, éclairage), avant tout design.
- Tâches : prototype isolé (page dédiée) qui affiche la position de la main ;
  mesurer latence et stabilité.
- Dépendances : aucune — peut démarrer en parallèle de v0.2.
- Validation : latence et précision mesurées ; décision go/no-go documentée ici.

**17. Décision : style de contrôle webcam** — ⚪ — `TODO` (décision ouverte)
- Objectif : choisir entre **raquette circulaire** (la main pilote l'angle,
  même jeu que la souris) et **bouclier libre** (la main pilote une position
  2D, gameplay différent).
- Tâches : essayer les deux sur le spike ; arbitrer.
- Dépendances : étape 16.
- Validation : décision écrite ici avec les arguments ; **aucun choix fait avant
  les essais**.

**18. Intégration calibrage** — ⚪ — `DONE` (hors validation webcam réelle)
- Objectif : la main contrôle le jeu en conditions réelles.
- Tâches : module `src/controls/webcam.ts` → `Command` (comme souris/CLI),
  calibrage au lancement, bascule webcam/souris dans l'UI.
- Réalisé : `WebcamController` (MediaPipe HandLandmarker, wasm/modèle CDN
  épinglés, delegate GPU puis CPU) ; conversion pure `palmCenter` →
  `handToPaddleAngle` (miroir horizontal) → `webcamCommand`, même interface
  que `mouse.ts` ; choix « JOUER · SOURIS / JOUER · WEBCAM » sur l'écran de
  départ + `?control=webcam` ; vignette webcam en coin (bordure verte si main
  détectée) ; HUD indique le mode actif. **Moteur inchangé** (aucun import
  engine dans le sens UI, aucun changement dans `src/engine`).
- Validation : 11 tests Vitest sur la conversion main → angle → `step()`
  (`npm test` 38/38) ; `npm run build` (tsc) vert ; `vite build` vert ;
  smoke headless (Playwright/Firefox, serveur Vite) : 2 boutons à l'écran de
  départ, `?control=webcam` → contrôle par défaut webcam, caméra absente →
  repli souris + toast, 0 erreur console.
- **Reste à vérifier à la main** : vraie webcam — qualité du suivi, latence,
  delegate GPU vs CPU, vignette.

**19. Robustesse et fallback webcam** — ⚪ — `IN PROGRESS`
- Objectif : détection perdue = pas de mort injuste.
- Tâches : lissage du suivi, détection de perte de main, repli souris
  automatique.
- Réalisé : repli automatique souris si caméra refusée/absente (avec délai
  borné 8 s sur `getUserMedia`, certaines environnements ne rejettent jamais)
  ou modèle non chargeable, + message court à l'écran ; main perdue →
  dernière commande nulle (la raquette reste en place).
- Reste : lissage du suivi (ex. moyenne glissante) et validation avec
  interruptions volontaires de la détection.

**20. Finitions v1.0** — ⚪ — `TODO`
- Objectif : version finale du semestre.
- Tâches : `report.md` (retour d'expérience, demandé par le plan), relecture
  README/PROGRESS, tags de version.
- Dépendances : étapes 15-19 (selon périmètre webcam retenu).
- Validation : remise conforme au cahier des charges du cours.

### v0.3 — Santé du noyau et difficulté (branche `feat/health-and-difficulty`, non fusionnée)

Objectif : une partie complète, compréhensible et plaisante à faire essayer à
des amis. Règles **dans le moteur** (identiques souris/webcam/CLI, déterministes).

- **H1. Vies et dégâts dans le moteur** — `DONE`. 3 vies par partie, un impact
  = 1 vie + projectile absorbé, invulnérabilité 1,5 s après un dégât (les
  impacts pendant la fenêtre sont absorbés sans dégât), game over à 0 vie,
  restart réinitialise tout. Paramètres dans `src/engine/balance.ts`.
  Preuve : `src/engine/__tests__/health.test.ts` (7 tests : vies initiales,
  dégât unitaire, absorption sous invulnérabilité, expiration, game over,
  restart, parité des commandes) ; `npm test` 49/49 ; `npm run build` vert.
- **H2. Retour visuel et compréhension** — `DONE` (validé en navigateur
  automatisé). Pastilles de vies dans le HUD (une par vie restante), flash
  rouge + secousse + « -1 » flottant + son de dégât à l'impact, clignotement
  du noyau pendant l'invulnérabilité, écran de départ expliquant l'objectif
  et les 3 vies, écran de fin avec score, temps de survie et REJOUER.
  Preuve : `scripts/health-check.mjs` (Playwright/Firefox headless, 6/6
  étapes PASS, 0 erreur console) : démarrage → premier dégât sans game over
  (lives 3→2, invulnérabilité active puis expirée) → game over à 0 vie →
  écran de fin → REJOUER remet 3 vies/score 0. `scripts/visual-check.mjs`
  toujours exit 0 (aucune régression de rendu).
- **H3. Difficulté progressive** — `DONE` (implémentation), **ressenti à
  valider avec des joueurs**. Délai de grâce de 2 s sans projectile, vitesse
  70→320 px/s (rampe 4 px/s²), intervalle de spawn 1,5→0,4 s sur 90 s
  (rampe linéaire, aucun saut brutal), le tout réglable dans
  `BALANCE.difficulty` (`src/engine/balance.ts`). Le spawn « bootstrap »
  (premier projectile immédiat) a été retiré car il contredisait la grâce.
  Preuve : `src/engine/__tests__/difficulty.test.ts` (4 tests : grâce,
  premier spawn, plafonds, pente bornée) ; parties observées en headless :
  première partie sans défense dure ~13 s (3 vies), la courbe démarre doucement.
- **À valider nous-mêmes avant de partager le jeu** :
  1. Ressenti réel des 3 vies et de l'invulnérabilité (durée de 1,5 s — assez
     courte ? pas frustrante ?) sur machine GPU.
  2. Courbe de difficulté sur des parties complètes avec contrôle souris puis
     webcam — ajuster `BALANCE` si les premières secondes sont trop vides ou
     la montée trop lente/rapide.
  3. **Confort de jeu en webcam avec une vraie caméra** : suivi de la main,
     latence, détection perdue — non vérifiable dans l'environnement agent
     (pas de webcam) ; seules les conversions main→angle sont testées.
  4. Retours des amis après les essais.

### v0.4 — Mode « Bouclier libre » (branche `feat/free-shield-mode`, non fusionnée)

Objectif (décision D1) : implémenter le second style de contrôle envisagé
sans remplacer le mode circulaire, pour pouvoir les comparer en conditions
réelles. La main déplace un bouclier en 2D ; contrôle souris équivalent et
commandes CLI adaptées. Règles **dans le moteur**, déterministes, identiques
aux deux modes (vies, dégâts, difficulté, score).

- **F1. Règles du moteur** — `DONE`. `GameState.mode` ('circular' | 'free'),
  `GameState.shield.pos`, `Command.shieldTarget`. Déplacement à vitesse
  bornée (420 px/s), zone interdite circulaire autour du noyau (90 px) :
  une cible dans la zone est repoussée à sa frontière, et un pas direct
  qui la franchirait déclenche un **glissement tangentiel** autour de la
  zone, du côté qui rapproche de la cible (anti-camping sans blocage).
  Collision par segment (demi-longueur 40 px, bouclier face au noyau),
  renvoi radial et score identiques au mode circulaire. Paramètres dans
  `BALANCE.freeShield` (`src/engine/balance.ts`).
  Preuve : `src/engine/__tests__/free-shield.test.ts` (12 tests : état
  initial, vitesse bornée, cible atteinte, anti-camping statique et en
  chemin avec arrivée de l'autre côté, bornes d'arène, renvoi centre et
  extrémités, non-re-renvoi, vies partagées, déterminisme, isolation des
  modes). `npm test` **73/73**, `npm run build` vert.
- **F2. Contrôles** — `DONE`. `freeMouseCommand` (pointeur → cible 2D),
  `handToShieldTarget` / `webcamFreeCommand` (main → cible 2D, même miroir
  horizontal), `WebcamController.getCommand` dispatche selon `state.mode`.
  Session CLI : `targetPos` persistante (comme `targetAngle`), commandes
  `shield <x> <y>`, `mode <circular|free>` et `reset [circular|free]`,
  garde-fous par mode, reprise propre des sessions antérieures (sans
  champ `mode`/`shield`).
  Preuve : 10 tests nouveaux (`mouse.test.ts`, `webcam.test.ts`,
  `cli.test.ts` dont parité moteur ↔ session CLI en mode libre) ; smoke
  CLI exécuté (`mode free` → `shield 100 400` → `step 120` → bouclier
  arrivé à la cible après glissement autour du noyau, 3 vies).
- **F3. Rendu et choix du mode** — `DONE`. Bouclier libre dessiné en arc
  autour du noyau passant par la position du bouclier (géométrie alignée
  sur le segment de collision), interpolé entre les pas, point blanc au
  centre contrôlé. Sélecteur de mode sur l'écran de départ (bouton
  « MODE : RAQUETTE CIRCULAIRE ⇄ BOUCLIER LIBRE » + description), `?mode=free`
  dans l'URL, HUD « contrôle · mode ». Le mode circulaire est inchangé.
  Preuve : `scripts/mode-check.mjs` (Playwright/Firefox headless,
  **11/11 étapes PASS, 0 erreur console**) :
  - circulaire (régression) : 25 s avec interception souris automatique,
    17 renvois, 3 vies intactes ;
  - libre (`?mode=free`) : partie lancée, bouclier hors zone interdite en
    continu, 30 s de jeu, 20 renvois, 2 vies (un projectile opposé a
    dépassé l'auto-pilote — gameplay, pas un défaut), pixels du bouclier
    vérifiés dans le framebuffer (509 cyan), game over → REJOUER relance
    une partie libre complète (3 vies, score 0) ;
  - sélecteur : un clic sur MODE bascule le départ en libre ;
  - `scripts/health-check.mjs` rejoué : 6/6 (aucune régression vies).
- **À valider nous-mêmes avant de fusionner/partager** :
  1. **Ressenti comparé des deux modes** à la souris puis à la webcam —
     c'est l'objet de D1 : le bouclier libre est-il plus lisible/ludique ?
  2. Réglages `BALANCE.freeShield` : 420 px/s suffit-il ? zone interdite de
     90 px : assez pour empêcher le camping, pas trop frustrante ?
  3. **Webcam en mode libre avec une vraie caméra** : non vérifiable dans
     l'environnement agent (pas de webcam) ; seules les conversions
     main → cible 2D sont testées.
  4. Équilibre du mode libre vs circulaire (le bouclier couvre moins
     d'angle, il est peut-être plus difficile) — à ajuster après essais.

### v0.5 — Niveaux de difficulté, i18n FR/EN, interface plein écran (branche `feat/difficulty`)

- **N1. Niveaux de difficulté dans le moteur** — `DONE`. `BALANCE.levels`
  (FACILE ×0,8 vitesse / spawn ×1,4 / grâce +1,5 s ; NORMAL ×1 ; DIFFICILE
  ×1,35 / ×0,7 / grâce −0,5 s), `GameState.level`,
  `createInitialState(seed, mode, level)`, `difficulty(elapsed, level)`,
  `gracePeriod(level)` — le niveau fait partie de l'état, le déterminisme
  est conservé. CLI : `reset [circular|free] [niveau 1-3]`. Sélecteur de 3
  boutons sur l'écran de départ (NORMAL actif par défaut), HUD
  « NIVEAU n · VAGUE n ».
  Preuve : 6 tests nouveaux dans `difficulty.test.ts` (défaut = normal,
  bornes 1..3, ordre des niveaux, niveau normal = courbe de base, grâce,
  intégration via `step`) ; smoke headless : `selectLevel(3)` puis départ →
  `state.level = 3`, HUD « LEVEL 3 · WAVE 1 ».
- **N2. Boutons à taille automatique** — `DONE`. `makeButton` mesure le
  libellé (sonde texte Phaser) et dimensionne le bouton
  (`w = max(160, texte + 56)`), texture mise en cache par taille et état
  actif ; `refreshButton` pour les libellés changeants (MODE, niveaux,
  langues). Plus de texte tronqué.
  Preuve : smoke headless — tous les boutons de l'écran de départ vérifiés
  `btnW ≥ txtW + 8` (PLAY·WEBCAM 245 px, MODE: CIRCULAR PADDLE 356 px…) ;
  `visual-check.mjs` exit 0 après mise à jour du clic vers la nouvelle
  position du bouton.
- **N3. Jeu en plein écran, plus de forme carrée** — `DONE`. Le monde du
  moteur devient rectangulaire : `GameState.world {width, height}` (à la
  place de `worldSize`), `createInitialState(seed, mode, level, world)`,
  spawns/clamps/sorties sur `world.width/height`, CLI = carré 800×800 par
  défaut (sessions anciennes reprises proprement). Côté rendu :
  `Scale.RESIZE` (canvas = fenêtre entière), fonds/HUD/écrans en fractions du
  monde, textures d'arène regénérées par taille, caméra `zoom cover` + pause
  auto si la fenêtre est redimensionnée en pleine partie. La souris est suivie
  sur toute la fenêtre (`window.pointermove` → `toGameCoords`).
  Preuve : 3 tests moteur (`engine.test.ts` : centre/bords du rectangle,
  bornes du bouclier libre, défaut 800×800) ; smoke headless 1280×720 :
  `state.world = {1280, 720}`, canvas 1280×720 à (0,0), resize 1600×900 →
  pause auto + zoom 1.25 ; `npm test` 87/87 ; `visual-check.mjs` exit 0
  (viewports ramenés à 800×800), `health-check.mjs` 6/6, `mode-check.mjs`
  11/11 ; captures relues (écrans proportionnels, boutons espacés).
- **N4. Boutons bien espacés et à la bonne taille** — `DONE` (voir N2) :
  espacements réguliers (gap 20 px entre toggles, boutons principaux
  espacés de 8 % de la hauteur), largeur minimale relevée (180 px) et marge
  interne 64 px.
- **N5. Bouton MENU après chaque partie** — `DONE`. L'écran de fin a deux
  boutons côte à côte : REJOUER et MENU (retour au menu initial, monde
  recréé à la taille fenêtre courante, caméra reset). Même bouton MENU dans
  l'overlay de pause.
  Preuve : smoke headless — game over → boutons ["PLAY AGAIN","MENU"], clic
  MENU → `phase='start'`, écran de départ recréé, zoom 1.
- **N6. Pause pendant le jeu** — `DONE`. Échap ou P bascule pause/reprise ;
  overlay PAUSE (REPRENDRE / MENU) ; la simulation et le rendu sont figés et
  l'accumulateur est remis à zéro à la reprise (pas de rattrapage en rafale).
  Redimensionner la fenêtre en pleine partie met en pause automatiquement.
  Preuve : smoke headless — ESC → `phase='paused'` + overlay, ESC →
  `playing` ; resize mid-game → `paused` + zoom cover.
- **N7. Effets sonores activables/désactivables (paramètres)** — `DONE`.
  `src/ui/audio.ts` : `isSoundEnabled()`/`setSoundEnabled()`, persisté
  `localStorage` `deflect.sound` (défaut : activé) ; chaque `play*` est
  gardé par `ctx && isSoundEnabled()`. Toggle SON ON/OFF dans l'écran
  PARAMÈTRES (à côté de la langue).
  Preuve : smoke headless — OFF → `deflect.sound='off'`,
  `isSoundEnabled() === false` ; ON → réactivé.
- **N4. Langues FR/EN + écran paramètres** — `DONE`. `src/ui/i18n.ts`
  (dictionnaire FR/EN complet, `t(key, params)`, langue persistée
  `localStorage` `deflect.lang`, défaut = langue du navigateur) ; tous les
  textes de l'UI passent par `t()` (écrans, HUD, toasts) ; bouton PARAMÈTRES
  sur l'écran de départ → écran avec FRANÇAIS/ENGLISH + RETOUR, HUD re-traduit
  à la volée.
  Preuve : 5 tests `src/ui/__tests__/i18n.test.ts` (roundtrip setLang/getLang,
  placeholders, clé inconnue, parité des clés FR/EN) ; smoke headless :
  `selectLang('en')` → HUD « MOUSE · CIRCULAR », retour à l'écran de départ
  avec libellés EN (EASY/NORMAL/HARD, PLAY·MOUSE…), `deflect.lang = en`.
- **N8. Fix layout (retour utilisateur : boutons superposés, tout décalé)** —
  `DONE`. Deux causes trouvées et corrigées : (1) `layoutToggleRow` et
  `makeButton` n'avaient pas la même règle de largeur (120 vs 180 px) →
  chevauchement horizontal des toggles ; règle unique `btnWidth()` partout ;
  (2) positions verticales en fractions < hauteur des boutons sur les écrans
  peu hauts → chevauchement vertical ; remplacé par un empilement adaptatif
  `stackY()` (centré, gap compressé) pour les 4 écrans. Guard `onResize`
  avant que la scène soit prête. `pointerWorld` réinitialisé à (0,0) comme
  le pointer Phaser.
  Preuve : smoke headless à 1366×640, 800×600, 1920×1080, 1280×720 (DPR 2),
  900×1200 (portrait) et après resize 1000×500 : **0 chevauchement**, noyau
  centré, monde = fenêtre, angle souris droite = 0 / haut = -π/2 partout, 0
  erreur console ; vrais clics souris sur HARD/SETTINGS/BACK/PLAY·MOUSE OK
  (niveau 3 appliqué, phase start→settings→start→playing) ; captures relues.
- **N9. Fix décalage noyau/bouclier en plein écran non carré (retour
  utilisateur : « le shield est en bas de l'écran »)** — `DONE`. Cause : le
  getter `R = W/2` était réutilisé pour l'axe Y → sur un écran 1366×640, le
  noyau et le bouclier étaient placés à y = 683 (W/2) au lieu de 320 (H/2),
  donc en bas/hors écran. Corrigé : getters `CX = W/2` et `CY = H/2`, tous les
  usages corrigés axe par axe (noyau, arcs du bouclier, anneaux, textes).
  Preuve : smoke 1366×640 — `coreGroup` à (683, 320) = centre exact, souris en
  haut → angle -π/2 → pixel du bouclier lu en (683, 200) = cyan [221,249,254],
  pixel à l'ancienne position (683, 683) = noir ; souris à droite → bouclier
  en (803, 320) ; 0 erreur console ; capture relue (noyau centré, bouclier à
  droite). `visual-check.mjs` exit 0, `health-check.mjs` 6/6, `mode-check.mjs`
  11/11, `npm test` 87/87.
- **Vérifications globales** — `npm test` **87/87** ; `npm run build` (tsc)
  vert ; `vite build` vert ; `visual-check.mjs` exit 0, `health-check.mjs`
  6/6, `mode-check.mjs` 11/11. Les scripts cliquent désormais par libellé
  (`emit('pointerdown')`) au lieu de coordonnées fixes, et leurs viewports
  sont à 800×800 (monde carré pour les zones pixel analysées).

### Idées hors périmètre (non décidées)

Ennemis, vagues, améliorations de raquette : **idées d'extension** évoquées,
aucune décision prise, aucun développement prévu dans cette feuille de route.
À rediscuter après v1.0.

## Décisions restantes à prendre

| # | Décision | Quand |
|---|---|---|
| D1 | Contrôle webcam : raquette circulaire vs bouclier libre | **Débloqué** : les deux modes sont jouables (`feat/free-shield-mode`) ; le choix définitif se fera aux essais réels, aucun mode ne remplace l'autre |
| D2 | Meilleur score : `localStorage` UI vs fichier CLI partagé | Étape 11 |
| D3 | Assets : formes vectorielles Phaser vs sprites | Étape 6 |
| D4 | Sons : oui/non, quels assets libres | Étape 13 |
| D5 | Sort de `keyboard.ts` (rotation auto) : remplacer ou supprimer | Étape 5 |
| D6 | Partage du travail à deux (qui : moteur, UI, webcam) | Dès maintenant |
| D7 | Faut-il une zone de sûreté / grâce au démarrage | Étape 12 — tranchée : grâce de 2 s implémentée (H3) ; durée à réajuster après essais |
| D8 | Réglages `BALANCE` (vies, invulnérabilité, courbe) après essais réels et retours des amis | v0.3, avant fusion/partage |
