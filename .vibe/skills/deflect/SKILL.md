---
name: deflect
description: Jouer à DEFLECT en agent via `npm run cli` — boucle reset / state / move / step pour défendre le noyau avec la raquette.
---

# DEFLECT — jouer via la CLI

DEFLECT est un jeu d'arcade 2D : un noyau central est attaqué par des
projectiles et vous devez les dévier avec une raquette qui se déplace sur un
arc de cercle autour du noyau. La CLI expose le moteur du jeu tel quel, avec
l'état persisté entre les invocations, ce qui permet la boucle agent :
lire l'état → décider → agir → avancer → relire.

Toutes les commandes se lancent depuis la racine du projet :

```bash
npm run cli -- <commande> [argument]
```

La session est stockée dans `.deflect-session.json` (chemin surchargeable via
la variable d'environnement `DEFLECT_SESSION`). Un pas de simulation vaut
`1/60 s` (`DT = 1/60` dans `src/controls/cli.ts`).

## Commandes

| Commande | Effet | Sortie |
|---|---|---|
| `npm run cli -- reset` | Nouvelle partie (seed 1) | `{"ok":true}` |
| `npm run cli -- state` | Affiche l'état complet de la partie | JSON de l'état (voir exemple ci-dessous) |
| `npm run cli -- move <angle>` | Fixe l'angle cible absolu de la raquette, en **radians** | `{"targetAngle":...,"paddle":{...}}` |
| `npm run cli -- step [n]` | Avance la simulation de `n` pas (défaut 1) | JSON de l'état après avancée |

Notes importantes :

- `move` ne déplace pas la raquette immédiatement : il enregistre un angle
  cible, et c'est le moteur qui oriente la raquette au pas suivant
  (orientation instantanée, `src/engine/step.ts`). Vérifiez le résultat avec
  `state` ou la sortie de `step`.
- `move` sur une partie terminée échoue avec « partie terminée — faites
  reset » (exit 1). Faites `reset` pour rejouer.
- `step` s'arrête de toute façon si `gameOver` devient vrai.

## Unité de l'angle de la raquette

L'angle de la raquette (`paddle.angle`) est en **radians**, mesuré autour du
noyau. Le centre de la raquette est placé à :

```
x = core.pos.x + cos(angle) * paddle.distance
y = core.pos.y + sin(angle) * paddle.distance
```

(`src/engine/collisions.ts`). Autrement dit : `angle = 0` → raquette à droite
du noyau, `angle = π/2` → en dessous (axe y vers le bas), etc. Pour viser un
projectile, calculez son angle vu du noyau :

```
angle_cible = atan2(projectile.pos.y - core.pos.y, projectile.pos.x - core.pos.x)
```

La raquette couvre un arc de `arcLength` radians (60°, soit `π/3`) centré sur
son angle, à `distance = 120` du noyau (noyau de rayon 30 dans un monde carré
de 800×800).

## Exemple de sortie réelle de `state`

Après `npm run cli -- reset` puis `npm run cli -- step 120` :

```json
{
  "worldSize": 800,
  "core": {
    "pos": { "x": 400, "y": 400 },
    "radius": 30
  },
  "paddle": {
    "angle": 0,
    "arcLength": 1.0471975511965976,
    "distance": 120
  },
  "projectiles": [
    {
      "id": 1,
      "pos": { "x": 311.9289849701272, "y": 656.6618017013552 },
      "vel": { "x": 25.965119563179456, "y": -75.66909914932114 },
      "radius": 8
    },
    {
      "id": 2,
      "pos": { "x": 52.22462663987014, "y": 153.03498877397558 },
      "vel": { "x": 70.85250192925893, "y": 50.31434159724601 },
      "radius": 8
    }
  ],
  "score": 0,
  "elapsed": 1.9999999999999978,
  "gameOver": false,
  "nextId": 3,
  "seed": 1
}
```

## Stratégie simple

1. **Viser le projectile le plus proche du noyau.** Pour chaque projectile de
   `state.projectiles`, calculez `atan2(pos.y - core.y, pos.x - core.x)` et
   prenez celui dont la distance au noyau `core.pos` est la plus petite (la
   menace la plus urgente). Envoyez `npm run cli -- move <cet angle>`.
2. **Avancer par petits pas.** Après chaque `move`, faites
   `npm run cli -- step 5` (ou 10) plutôt qu'un grand saut : les projectiles
   bougent vite et un grand pas peut les laisser traverser l'arc de la
   raquette sans que vous ayez réévalué la cible.
3. **Répeter la boucle** : `state` → choisir l'angle du projectile le plus
   proche → `move` → `step` de quelques pas → relire `state`. Le score
   augmente à chaque projectile dévié ; la partie se termine (`gameOver:
   true`) si un projectile touche le noyau — faites alors `reset`.
