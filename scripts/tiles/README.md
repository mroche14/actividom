# Pipeline tuiles Protomaps → R2 (Guadeloupe)

> **⚠️ NON EXÉCUTÉ — nécessite `CLOUDFLARE_API_TOKEN` (+ `CLOUDFLARE_ACCOUNT_ID`) et le CLI `pmtiles`.**
>
> Ce document **décrit** la génération du fichier `guadeloupe.pmtiles` et son upload sur
> le bucket R2 `swe-bucket`. Au moment où il est écrit, **aucune de ces commandes n'a été
> lancée** : le token Cloudflare est absent de l'environnement de la boucle et le CLI
> `pmtiles` n'est pas installé. La **route de service** est, elle, déjà livrée et testée
> (`apps/api/src/routes/tiles.ts`, `GET /tiles/:key`, support `Range`) — il ne manque que
> **l'objet dans R2**. Voir la tâche **P5.5** (BACKLOG, addenda) et la **question Q2**
> (`docs/loop/OPEN-QUESTIONS.md`).

## Vue d'ensemble

PMTiles est un **fichier unique** (l'archive de toutes les tuiles + un index) lu par
**plages d'octets** directement par le navigateur (MapLibre via le protocole `pmtiles://`).
On ne génère donc pas des milliers de fichiers : on produit **un** `.pmtiles`, on le dépose
sur R2, et le Worker le sert avec support des requêtes `Range`. Coût : **gratuit à vie**
(R2 a un palier gratuit généreux ; les tuiles Protomaps sont sous licence ouverte).

```
build.protomaps.com/<DATE>.pmtiles   (planète, ~100+ Go)
        │  pmtiles extract --bbox=<Guadeloupe>   (téléchargement PARTIEL par Range)
        ▼
guadeloupe.pmtiles                   (quelques Mo)
        │  wrangler r2 object put swe-bucket/guadeloupe.pmtiles
        ▼
R2 swe-bucket  ──(binding TILES)──▶  Worker  GET /tiles/guadeloupe.pmtiles  ──▶  MapLibre
```

## Prérequis

1. **CLI `pmtiles`** (go-pmtiles). Installation au choix :
   - `go install github.com/protomaps/go-pmtiles/cmd/pmtiles@latest` (nécessite Go) ;
   - ou un binaire depuis les *releases* GitHub : <https://github.com/protomaps/go-pmtiles/releases>.
   - Vérifier : `pmtiles version`.
2. **Token Cloudflare** exporté dans le shell (scopes : *Workers R2 Storage : Edit*, cf.
   `docs/loop/CLOUDFLARE.md`) :
   ```sh
   export CLOUDFLARE_ACCOUNT_ID=…
   export CLOUDFLARE_API_TOKEN=…
   ```
   `wrangler` les lit automatiquement.

## Étape 1 — Extraire la Guadeloupe depuis le build Protomaps

Le service `build.protomaps.com` publie un `.pmtiles` planétaire daté. `pmtiles extract`
ne télécharge **que** les octets couvrant la *bounding box* demandée (via Range HTTP),
ce qui rend l'opération légère sans rapatrier la planète entière.

Bounding box approximative de la Guadeloupe (archipel) : **`-61.81,15.83,-60.99,16.52`**
(ouest, sud, est, nord — englobe Basse-Terre, Grande-Terre, Marie-Galante, les Saintes,
La Désirade).

```sh
# Remplacer <DATE> par un build daté réel listé sur https://build.protomaps.com/
pmtiles extract https://build.protomaps.com/<DATE>.pmtiles guadeloupe.pmtiles \
  --bbox=-61.81,15.83,-60.99,16.52
```

Contrôle rapide du fichier produit (métadonnées + couverture) :

```sh
pmtiles show guadeloupe.pmtiles
```

## Étape 2 — Uploader sur R2

```sh
pnpm --filter @swe/api exec wrangler r2 object put swe-bucket/guadeloupe.pmtiles \
  --file=guadeloupe.pmtiles \
  --content-type=application/octet-stream
```

> Le binding R2 `TILES` → bucket `swe-bucket` est déjà déclaré dans
> `apps/api/wrangler.toml`. L'upload nécessite le token exporté (étape Prérequis #2).

Vérifier que l'objet est présent :

```sh
pnpm --filter @swe/api exec wrangler r2 object get swe-bucket/guadeloupe.pmtiles --pipe | head -c 16 | xxd
```

(Les 7 premiers octets d'un PMTiles v3 sont la chaîne magique `PMTiles`.)

## Étape 3 — Vérifier le service par le Worker

Une fois l'objet en place, la route **déjà livrée** le sert :

```sh
# En prod (après déploiement P9.2) ou en dev (wrangler dev) :
curl -i https://<worker>/tiles/guadeloupe.pmtiles -H 'Range: bytes=0-6'
# → 206 Partial Content, Content-Range: bytes 0-6/<taille>, corps = "PMTiles"
```

Le front (**P5.2**) pointera la carte sur cette URL via le protocole `pmtiles://` :

```js
import { Protocol } from "pmtiles";
const protocol = new Protocol();
maplibregl.addProtocol("pmtiles", protocol.tile);
// style source: { url: "pmtiles://https://<worker>/tiles/guadeloupe.pmtiles" }
```

## Statut

- **Route de service** : ✅ livrée + testée (`apps/api/src/routes/tiles.ts`,
  `apps/api/src/routes/tiles.test.ts`).
- **Génération + upload** (ce document) : ⛔ **non exécuté** — bloqué sur
  `CLOUDFLARE_API_TOKEN` + CLI `pmtiles` (tâche **P5.5**, question **Q2**).
- Tant que l'upload n'a pas tourné, **le bucket R2 est vide** et
  `GET /tiles/guadeloupe.pmtiles` renverra **404** en prod.
