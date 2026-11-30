---
name: deflect
description: Jouer à DEFLECT en agent via `npm run cli` — boucle reset / state / move ou shield / step pour défendre le noyau (raquette circulaire ou bouclier libre).
---

# DEFLECT — jouer via la CLI

DEFLECT est un jeu d'arcade 2D : un noyau central est attaqué par des
projectiles et vous devez les dévier, au choix avec une **raquette** qui se
déplace sur un arc de cercle autour du noyau (mode `circular`) ou avec un
**bouclier libre** que vous placez n'importe où en 2D (mode `free`). La CLI
expose le moteur du jeu tel quel, avec l'état persisté entre les invocations,
ce qui permet la boucle agent : lire l'état → décider → agir → avancer →
relire.

Toutes les commandes se lancent depuis la racine du projet :

```bash
npm run cli -- <commande> [arguments]
```

La session est stockée dans `.deflect-session.json` (chemin surchargeable via
la variable d'environnement `DEFLECT_SESSION`). Un pas de simulation vaut
`1/60 s` (`DT = 1/60` dans `src/controls/cli.ts`).

## Commandes

| Commande | Effet | Sortie |
|---|---|---|
| `npm run cli -- reset [circular\|free] [niveau 1-3]` | Nouvelle partie (seed 1), mode au choix (défaut `circular`), niveau au choix (défaut 2, borné à [1-3]) | `{"ok":true,"mode":"...","level":N}` |
| `npm run cli -- mode <circular\|free>` | Change de mode — repart d'une nouvelle partie | `{"ok":true,"mode":"..."}` |
| `npm run cli -- state` | Affiche l'état complet de la partie | JSON de l'état (voir exemples ci-dessous) |
| `npm run cli -- move <angle>` | Mode circulaire : fixe l'angle cible absolu de la raquette, en **radians** | `{"targetAngle":...,"paddle":{...}}` |
| `npm run cli -- dist <n>` | Mode circulaire : fixe la **distance cible** de la raquette au noyau (px, clampée à [60, 360] par `BALANCE.paddle`) — change d'anneau visible (120/200/280/352, voir `RING_RADII`) | `{"targetDistance":...,"paddle":{...}}` |
| `npm run cli -- shield <x> <y>` | Mode libre : fixe la position cible du bouclier (coordonnées monde) | `{"targetPos":{...},"shield":{...}}` |
| `npm run cli -- step [n]` | Avance la simulation de `n` pas (défaut 1) | JSON de l'état après avancée |

Notes importantes :

- Chaque mode n'accepte que sa commande de contrôle : `move` et `dist` en mode
  `free` échouent avec « mode bouclier libre — utilisez shield <x> <y> », et
  `shield` en mode `circular` échoue avec « mode circulaire — utilisez move <angle> »
  (exit 1 dans les deux cas).
- `move`/`dist` ne déplacent pas la raquette immédiatement : ils enregistrent
  une cible (angle et/ou distance), et c'est le moteur qui applique au pas
  suivant (orientation et distance instantanées, `src/engine/step.ts`).
  En mode `free`, `shield` enregistre une cible et le bouclier se déplace vers
  elle à vitesse bornée (1200 px/s) au fil des pas. Vérifiez le résultat avec
  `state` ou la sortie de `step`.
- `move`/`dist`/`shield` sur une partie terminée échouent avec « partie terminée —
  faites reset » (exit 1). Faites `reset` pour rejouer.
- `step` s'arrête de toute façon si `gameOver` devient vrai.

## Niveaux de difficulté

`reset` accepte un second argument : le niveau de difficulté, entier de **1 à
3** (défaut **2**, ramené dans [1-3] par `clampLevel` dans
`src/engine/balance.ts`). Le niveau est stocké dans l'état (`state.level`) et
module la courbe de difficulté de base (`BALANCE.difficulty`) via
`BALANCE.levels` :

| Niveau | Nom | `speedMult` | `spawnMult` | `graceBonus` |
|---|---|---|---|---|
| 1 | facile | 0,8 | 1,4 | +1,5 s |
| 2 | normal (défaut) | 1 | 1 | 0 |
| 3 | difficile | 1,35 | 0,7 | −0,5 s |

Concrètement (`difficulty()` et `gracePeriod()` dans `src/engine/spawner.ts`) :

- **vitesse des projectiles** : `(baseSpeed + speedRamp × temps) × speedMult`,
  plafonnée à `maxSpeed` (320 px/s) — niveau 1 = 20 % plus lent, niveau 3 =
  35 % plus rapide ;
- **intervalle de spawn** : part de `baseSpawnInterval × spawnMult` (1,5 s) et
  descend linéairement en 90 s vers `minSpawnInterval × spawnMult` (0,4 s) —
  niveau 1 spawne 40 % moins souvent, niveau 3 30 % plus souvent ;
- **délai de grâce** avant le premier projectile : 2 s + `graceBonus`
  (3,5 s au niveau 1, 1,5 s au niveau 3).

Exemples : `npm run cli -- reset circular 1` → `{"ok":true,"mode":"circular","level":1}` ;
`npm run cli -- reset free 3` → `{"ok":true,"mode":"free","level":3}`.

## Cœur : vies et invulnérabilité

L'état contient `lives` (vies restantes du noyau, **3 au départ**) et
`invulnerable` (secondes d'invulnérabilité restantes). Quand un projectile
touche le noyau, il est absorbé, `lives` diminue de 1 et le noyau devient
invulnérable pendant 1,5 s (`BALANCE.invulnerability` dans
`src/engine/balance.ts`) — une salve ne peut donc pas vider toutes les vies
d'un coup. La partie se termine (`gameOver: true`) quand `lives` atteint 0.

## Powerups

L'état contient aussi `powerups` (powerups posés dans l'arène :
`{id, pos, radius, type, expiresAt}`), `powerupTimer`, `nextPowerupId`, et les
horodatages d'effet `shieldUntil` / `novaUntil` / `slowUntil` (valeur de
`elapsed` jusqu'à laquelle l'effet est actif ; 0 = inactif).

Un powerup apparaît toutes les 15 s (`BALANCE.powerups.spawnInterval`) après
le délai de grâce, avec au plus 2 powerups posés en même temps (`maxActive`),
en mode circulaire sur **l'un des anneaux visibles** (`RING_RADII` =
120/200/280/352 px, angle aléatoire), en mode libre à au moins 90 px du
noyau et des bords (`margin`), et expire sans être récolté après 15 s (`ttl`).
Trois types :

| Type | Effet (durées dans `BALANCE.powerups`) |
|---|---|
| `shield` | 8 s (`shieldDuration`) : le noyau est protégé — un projectile qui le touche est absorbé **sans retirer de vie** |
| `nova` | 5 s (`novaDuration`) : **tous les projectiles sont éliminés** et aucun nouveau n'apparaît pendant la fenêtre |
| `slow` | 6 s (`slowDuration`) : les projectiles avancent à 45 % de leur vitesse (`slowFactor`) |

Pour récolter un powerup, amenez la raquette ou le bouclier sur sa position :
`move <atan2(pu.pos.y - core.y, pu.pos.x - core.x)>` en circulaire, ou
`shield <pu.pos.x> <pu.pos.y>` en mode libre. L'effet s'active au pas suivant
(`shieldUntil`/`novaUntil`/`slowUntil` = `elapsed` + durée) et le powerup
disparaît de `powerups`.

## Mode circulaire : unité de l'angle de la raquette

L'angle de la raquette (`paddle.angle`) est en **radians**, mesuré autour du
noyau. Le centre de la raquette est placé à :

```
x = core.pos.x + cos(angle) * paddle.distance
y = core.pos.y + sin(angle) * paddle.distance
```

(`src/engine/collisions.ts`). Autrement dit : `angle = 0` → raquette à droite
du noyau, `angle = π/2` → en dessous (axe y vers le bas), etc. La distance
`paddle.distance` peut aussi changer via la commande `paddleDistance` (clampée
entre `BALANCE.paddle.minDistance` = 60 et `maxDistance` = 360) : dans le jeu
navigateur, ce sont les touches ↑/↓ (ou Z/S selon le paramètre CLAVIER) qui
font sauter la raquette d'un anneau visible à l'autre (120/200/280/352 px),
tandis que la souris/webcam continue de viser l'angle. La CLI ne fixe que
l'angle (`move`), donc `paddle.distance` y reste à 120. Pour viser un
projectile, calculez son angle vu du noyau :

```
angle_cible = atan2(projectile.pos.y - core.pos.y, projectile.pos.x - core.pos.x)
```

La raquette couvre un arc de `arcLength` radians (60°, soit `π/3`) centré sur
son angle, à `distance = 120` du noyau (noyau de rayon 30 dans une arène de
800×800, `world: {"width": 800, "height": 800}`).

## Mode libre : le bouclier

En mode `free`, c'est `shield.pos` qui compte : le centre d'un segment de
collision de demi-longueur 40 px (`BALANCE.freeShield.halfLength`), orienté
vers le noyau. `shield <x> <y>` fixe la cible ; le bouclier s'y rend à au plus
1200 px/s (`freeShield.speed`) et **glisse le long du cercle interdit** s'il
devait le franchir. Contraintes (`clampShieldTarget` dans
`src/engine/step.ts`) :

- le bouclier ne peut pas camper sur le noyau : sa cible est ramenée à au
  moins **90 px du centre du noyau** (`minCoreDistance`) ;
- il reste dans l'arène avec une marge de 16 px + 40 px de demi-longueur
  (`arenaMargin + halfLength`).

## Exemple de sortie réelle de `state` — mode circulaire

Après `npm run cli -- reset circular` puis `npm run cli -- step 240` :

```json
{
  "world": {
    "width": 800,
    "height": 800
  },
  "core": {
    "pos": { "x": 400, "y": 400 },
    "radius": 30
  },
  "mode": "circular",
  "paddle": {
    "angle": 0,
    "arcLength": 1.0471975511965976,
    "distance": 120
  },
  "shield": {
    "pos": { "x": 520, "y": 400 }
  },
  "projectiles": [
    {
      "id": 1,
      "pos": { "x": 694.2325699988336, "y": 128.38088144416702 },
      "vel": { "x": -57.36172941235156, "y": 52.95315328919144 },
      "radius": 8
    },
    {
      "id": 2,
      "pos": { "x": 28.49221547477267, "y": 161.4880208740425 },
      "vel": { "x": 70.63009446730197, "y": 45.34527759298028 },
      "radius": 8
    }
  ],
  "score": 0,
  "lives": 3,
  "invulnerable": 0,
  "elapsed": 3.9999999999999907,
  "spawnTimer": 0.9494444444444459,
  "gameOver": false,
  "nextId": 3,
  "seed": 1,
  "level": 2
}
```

## Exemple de sortie réelle de `state` — mode libre

Après `npm run cli -- reset free`, `npm run cli -- shield 600 200` puis
`npm run cli -- step 240` :

```json
{
  "world": {
    "width": 800,
    "height": 800
  },
  "core": {
    "pos": { "x": 400, "y": 400 },
    "radius": 30
  },
  "mode": "free",
  "paddle": {
    "angle": 0,
    "arcLength": 1.0471975511965976,
    "distance": 120
  },
  "shield": {
    "pos": { "x": 600, "y": 200 }
  },
  "projectiles": [
    {
      "id": 1,
      "pos": { "x": 694.2325699988336, "y": 128.38088144416702 },
      "vel": { "x": -57.36172941235156, "y": 52.95315328919144 },
      "radius": 8
    },
    {
      "id": 2,
      "pos": { "x": 28.49221547477267, "y": 161.4880208740425 },
      "vel": { "x": 70.63009446730197, "y": 45.34527759298028 },
      "radius": 8
    }
  ],
  "score": 0,
  "lives": 3,
  "invulnerable": 0,
  "elapsed": 3.9999999999999907,
  "spawnTimer": 0.9494444444444459,
  "gameOver": false,
  "nextId": 3,
  "seed": 1,
  "level": 2
}
```

## Stratégie

### Mode circulaire

1. **Viser le projectile le plus proche du noyau.** Pour chaque projectile de
   `state.projectiles`, calculez `atan2(pos.y - core.y, pos.x - core.x)` et
   prenez celui dont la distance au noyau `core.pos` est la plus petite (la
   menace la plus urgente). Envoyez `npm run cli -- move <cet angle>`.
2. **Changer d'anneau si besoin.** La raquette se déplace aussi sur les
   anneaux visibles (`RING_RADII` = 120/200/280/352 px) : `npm run cli --
   dist <rayon>` fixe la distance cible (clampée [60, 360]). Mettez la
   raquette sur l'anneau du projectile à intercepter quand il est loin du
   noyau (`dist` ≈ `hypot(p.pos - core.pos)`, arrondi à l'anneau le plus
   proche), ou sur l'anneau d'un powerup pour le récolter.
3. **Récolter les powerups.** `state.powerups` liste les powerups posés. Pour
   viser l'un d'eux : `angle = atan2(pu.pos.y - core.y, pu.pos.x - core.x)` et
   `rayon = round(hypot(pu.pos.x - core.x, pu.pos.y - core.y))`, puis
   `move <angle>` + `dist <rayon>`. L'effet (`shield`/`nova`/`slow`, voir la
   section Powerups) s'active au pas suivant — surveillez `shieldUntil` /
   `novaUntil` / `slowUntil` dans `state`.
4. **Avancer par petits pas.** Après chaque `move`/`dist`, faites
   `npm run cli -- step 5` (ou 10) plutôt qu'un grand saut : les projectiles
   bougent vite et un grand pas peut les laisser traverser l'arc de la
   raquette sans que vous ayez réévalué la cible.
5. **Répeter la boucle** : `state` → choisir l'angle (et l'anneau) du
   projectile le plus proche → `move`/`dist` → `step` de quelques pas →
   relire `state`. Le score augmente à chaque projectile dévié ; la partie se
   termine (`gameOver: true`) quand les 3 vies sont perdues — faites alors
   `reset`.

### Mode libre

1. **Intercepter, ne pas attendre.** Contrairement à la raquette, le bouclier
   va *au-devant* du projectile : visez un point sur sa trajectoire, pas le
   noyau. Pour le projectile le plus menaçant, projetez sa position future
   `pos + vel * t` et envoyez `npm run cli -- shield <x> <y>` sur ce point
   (le segment de 80 px de long, orienté vers le noyau, couvre large).
2. **Anticiper le déplacement borné.** Le bouclier avance à 1200 px/s : à
   `step 5` (1/12 s) il ne parcourt que ~100 px. Choisissez des cibles
   atteignables avant l'impact, ou enchaînez les `shield` intermédiaires.
3. **Garder ses distances.** Ne ciblez jamais à moins de 90 px du noyau
   (la cible serait ramenée sur le cercle interdit) et restez dans l'arène :
   la marge de 56 px (16 + 40) s'applique sur chaque bord.
4. **Répeter la boucle** : `state` → choisir le point d'interception du
   projectile le plus proche du noyau → `shield <x> <y>` → `step` de
   quelques pas → relire `state`. Surveillez `lives` : chaque projectile
   qui atteint le noyau en coûte une (avec 1,5 s d'invulnérabilité après
   chaque dégât).
