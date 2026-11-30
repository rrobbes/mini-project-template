# DEFLECT

Mini-projet de jeu d'arcade 2D contrôlé à la main via une webcam.

## Lancer le jeu

- `npm install` (une seule fois), puis `npm start` : le jeu s'ouvre dans le
  navigateur sur http://localhost:5173. Cliquez sur « JOUER · SOURIS » ou
  « JOUER · WEBCAM », ou appuyez sur Espace pour démarrer.
- `npm run cli -- reset [circular|free] [niveau 1-3] | move <angle> |
  shield <x> <y> | mode <circular|free> | step [n] | state` : jouer en ligne
  de commande (mode agent), sans fenêtre graphique.
- `npm test` : lancer les tests (Vitest).

## Deux modes de jeu

- **Raquette circulaire** (défaut) : le bouclier glisse sur un arc autour du
  noyau ; vous pilotez son angle (souris, webcam ou `move <angle>` en CLI).
- **Bouclier libre** : le bouclier se déplace en 2D dans l'arène ; vous
  pilotez sa position (pointeur, main ou `shield <x> <y>` en CLI). Il ne
  peut pas s'approcher à moins de 90 px du noyau (anti-camping) et se déplace
  à vitesse bornée (420 px/s).

Le mode se choisit sur l'écran de départ (bouton « MODE : … »), via
`?mode=free` dans l'URL, ou via `npm run cli -- mode free`. Les règles
(vies, dégâts, difficulté, score) sont identiques dans les deux modes et
vivent dans le moteur : même seed et mêmes commandes → même partie.

Contrôle webcam : ouvrez http://localhost:5173/?control=webcam pour
présélectionner la webcam (Espace démarre alors directement à la main). La
raquette suit le centre de votre paume — l'angle autour du noyau en mode
circulaire, la position 2D en mode libre (effet miroir dans les deux cas).
Si la caméra est refusée, absente ou si le modèle MediaPipe ne se charge
pas, le jeu retombe automatiquement sur la souris avec un message à
l'écran, et une vignette du flux webcam s'affiche en coin d'écran quand le
mode webcam est actif.

## Niveaux de difficulté

Trois niveaux au choix sur l'écran de départ — **FACILE / NORMAL / DIFFICILE**
(NORMAL par défaut) : multiplicateurs sur la vitesse des projectiles,
l'intervalle de spawn et le délai de grâce (voir `BALANCE.levels` dans
`src/engine/balance.ts`). Le niveau fait partie de l'état du moteur
(`state.level`), le jeu reste déterministe. En CLI :
`npm run cli -- reset circular 3` (niveau 3).

## Langues (FR/EN)

Bouton « PARAMÈTRES » sur l'écran de départ : choix **FRANÇAIS / ENGLISH**,
persisté dans le navigateur (`localStorage`). Par défaut, la langue du
navigateur est utilisée.

## Interface plein écran

Le jeu occupe **toute la fenêtre**, sans forme carrée ni bandes : le monde du
moteur est rectangulaire et prend la taille de la fenêtre à chaque partie
(`Scale.RESIZE` côté Phaser, `state.world = {width, height}`). Les fonds, le
HUD et les écrans sont positionnés en fractions du monde ; la souris pilote
le bouclier sur toute la fenêtre. Les boutons s'ajustent automatiquement à
la taille de leur texte et sont espacés régulièrement.

## Pause, menu et son

- **Pause** pendant la partie : Échap ou P (overlay avec REPRENDRE / MENU) ;
  la simulation ne rattrape pas le temps de pause.
- Après chaque partie, l'écran de fin propose **REJOUER** et **MENU** (retour
  au menu initial).
- **Effets sonores activables/désactivables** dans PARAMÈTRES (persisté dans
  le navigateur) — les sons sont synthétisés en WebAudio, aucun fichier.

## Concept

Un noyau se trouve au centre de l'écran. Des projectiles arrivent de plus en
plus vite depuis les bords vers ce noyau. Le joueur contrôle un bouclier
(arc autour du noyau ou bouclier libre en 2D) et doit renvoyer les
projectiles avant qu'ils touchent le noyau.

- Le noyau a **3 vies** ; chaque projectile qui l'atteint en retire une,
  puis une courte invulnérabilité (1,5 s) évite de perdre toutes ses vies
  d'un coup. Game over à 0 vie.
- Projectile renvoyé = **1 point**.
- **Difficulté progressive** : 2 s de grâce au départ, puis vitesse et
  fréquence des projectiles augmentent régulièrement (réglable dans
  `src/engine/balance.ts`).

Objectif : survivre le plus longtemps possible et marquer le meilleur score
(meilleur score conservé entre les parties via le navigateur).

## Technologies envisagées

- **TypeScript** : langage principal du jeu et de la CLI.
- **Phaser** : rendu 2D et boucle de jeu (canvas).
- **MediaPipe (Hands)** : détection de la main à partir du flux webcam,
  côté navigateur.

Ce sont des choix de départ. MediaPipe en particulier est le point le moins
sûr : si le suivi de la main pose problème, on basculera sur une solution
plus simple (contrôle souris ou clavier), en gardant le même moteur.

## Architecture

On veut séparer le moteur du jeu de son interface :

- **Moteur (`engine`)** : logique pure du jeu, sans rendu ni entrée. État
  (position du noyau, de la raquette, des projectiles, score), simulation
  pas à pas, collisions. Le moteur est déterministe : la même suite de
  commandes donne toujours la même partie.
- **Affichage (`ui`)** : rendu Phaser, lit l'état du moteur et l'affiche.
- **Contrôles** : des modules interchangeables qui envoient des commandes
  au moteur (`Command` = angle cible en mode circulaire, position cible en
  mode bouclier libre) :
  - **souris** : le pointeur pilote le bouclier (angle ou position 2D) ;
  - **webcam** : MediaPipe traduit la position de la main en commande
    (pour un humain) ;
  - **CLI** : un agent (ou un humain) interagit avec le même moteur en
  ligne de commande.

Schéma :

```
             ┌────────────┐
 webcam ────►│  controls  ├──┐
 (MediaPipe) └────────────┘  │    ┌────────┐    ┌─────────┐
                            ├───►│ moteur │───►│ rendu   │
 CLI (agent) ────────────────┘    └────────┘    │ (Phaser)│
                                               └─────────┘
```

## Jouer sans webcam : mode agent

Le professeur demande que l'application soit utilisable par un agent. Le
moteur étant indépendant du rendu, on prévoit une CLI minimale qui permet de :

- récupérer l'état du jeu (positions, score, projectiles en vol) ;
- déplacer la raquette (`move <angle>`, mode circulaire) ou le bouclier
  (`shield <x> <y>`, mode libre) ;
- changer de mode (`mode <circular|free>`, nouvelle partie) ;
- avancer la simulation d'un nombre de pas donné.

L'agent joue donc en boucle : lire l'état, décider d'un déplacement, avancer.
Aucune webcam ni fenêtre graphique n'est nécessaire. Si le temps le permet,
on ajoutera un petit skill Vibe pour expliquer à l'agent comment utiliser
cette CLI.

## Plan de développement (jusqu'au 30 novembre)

- **Étape 1 — moteur minimal** : état du jeu, projectiles, collisions,
  score, partie jouable au clavier/souris pour tester.
- **Étape 2 — rendu Phaser** : affichage du moteur à l'écran, boucle de jeu
  liée à la simulation.
- **Étape 3 — CLI agent** : commandes état / déplacement / pas de
  simulation, réutilisant le moteur tel quel.
- **Étape 4 — contrôle webcam** : intégration MediaPipe, calibrage de la
  position de la main vers la raquette.
- **Étape 5 — finition** : score persistant (meilleure partie), équilibrage
  de la difficulté, `report.md` avec le retour d'expérience.

Priorités : le moteur et la CLI d'abord (cœur du projet et demande du
professeur), la webcam ensuite (risque le plus élevé, mais pas bloquante
pour le reste).

## Difficultés anticipées

- **Suivi de la main** : fluidité et fiabilité de MediaPipe selon
  l'éclairage et la webcam. C'est la partie la plus incertaine, d'où un
  fallback souris/clavier.
- **Latence** : chaîne webcam → MediaPipe → moteur → rendu ; il faut que
  le mouvement reste jouable.
- **Découpage moteur / affichage** : garder le moteur vraiment pur
  (sans dépendance à Phaser) demande de la discipline dès le début.
- **Simulation pas à pas pour l'agent** : il faut garantir que le moteur
  tourne de manière identique avec et sans interface graphique.
- **Cadence de travail à deux** sur un petit repo : se répartir moteur,
  rendu et webcam sans se marcher dessus.
