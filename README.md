# DEFLECT

Mini-projet de jeu d'arcade 2D contrôlé à la main via une webcam.

## Lancer le jeu

- `npm install` (une seule fois), puis `npm start` : le jeu s'ouvre dans le
  navigateur sur http://localhost:5173. Cliquez sur « JOUER · SOURIS » ou
  « JOUER · WEBCAM », ou appuyez sur Espace pour démarrer.
- `npm run cli -- reset | move <angle> | step [n] | state` : jouer en ligne de
  commande (mode agent), sans fenêtre graphique.
- `npm test` : lancer les tests (Vitest).

Contrôle webcam : ouvrez http://localhost:5173/?control=webcam pour
présélectionner la webcam (Espace démarre alors directement à la main). La
raquette suit le centre de votre paume par rapport au centre de l'image
(effet miroir). Si la caméra est refusée, absente ou si le modèle MediaPipe
ne se charge pas, le jeu retombe automatiquement sur la souris avec un
message à l'écran, et une vignette du flux webcam s'affiche en coin d'écran
quand le mode webcam est actif.

## Concept

Un noyau se trouve au centre de l'écran. Des projectiles arrivent de plus en
plus vite depuis les bords vers ce noyau. Le joueur contrôle une raquette
virtuelle (un arc autour du noyau) en déplaçant sa main devant la webcam, et
doit renvoyer les projectiles avant qu'ils touchent le noyau.

Objectif : survivre le plus longtemps possible et marquer le meilleur score.

## Fonctionnalités prévues

- Projectile renvoyé = 1 point ; noyau touché = fin de partie.
- Difficulté croissante : vitesse et fréquence des projectiles augmentent
  avec le temps.
- Position de la raquette contrôlée par la position de la main devant la
  webcam.
- Score et meilleure distance affichés en fin de partie.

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
- **Contrôles** : deux modules interchangeables qui envoient des commandes
  au moteur :
  - **webcam** : MediaPipe traduit la position de la main en position de
    raquette (pour un humain) ;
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
- déplacer la raquette (position absolue sur l'arc) ;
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
