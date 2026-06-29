<p align="center">
  <img src="docs/readme-hero.jpg" alt="Actividom — séances de foot du soir en Guadeloupe : terrain de quartier au coucher de soleil, lagon turquoise et relief volcanique en fond" width="100%">
</p>

# Actividom — Foot informel en Guadeloupe

**Actividom** : application **web (PWA) + Android** pour **découvrir, organiser et rejoindre** des séances de football informelles entre amis (un « swe » en créole) en Guadeloupe — et pour cartographier les terrains, leurs autorisations et les contacts qui en permettent l'usage.

> **« swe »** : terme créole désignant une séance de foot informelle entre amis — le concept au cœur d'**Actividom**. Dans le code, on dit **Séance**. Tout le vocabulaire est figé dans [`CONTEXT.md`](./CONTEXT.md).

## Ce que fait l'app

- **Carte des séances** près de chez toi (MapLibre), inscription en un toucher (jauge indicative, jamais bloquante).
- **Cartes joueurs façon FIFA** : 5 axes (Vitesse, Technique, Passe, Défense, Physique) + Fair-play, **notés par les pairs**. Calibré **une seule fois** (≈3 notes) puis on te laisse tranquille ; redemandable si tu as progressé.
- **Alertes géo** : « préviens-moi des séances à 15 min » (rayon-proxy gratuit) et/ou par commune, via push Web.
- **Terrains & autorisations** : nature d'accès (libre/sur accord/payant), **éclairage** (clé du foot du soir) et contacts — léger en MVP, répertoire complet en phase 2.

## Architecture

Contrainte fondatrice : **100 % gratuit et pérenne, sans jamais payer** → tout sur Cloudflare.

| Couche | Techno | Pourquoi |
|---|---|---|
| Front | React + Vite, **PWA** | Installable partout, push Web gratuites (même iOS, voir ADR 0002) |
| Backend | **TypeScript + Hono** sur Cloudflare **Workers** | Pas de cold-start, gratuit à vie, types partagés (ADR 0001) |
| Base de données | Cloudflare **D1** (SQLite) + Drizzle ORM | Serverless, gratuit, migrations versionnées |
| Auth | **Better Auth**, OAuth Google/Apple, sessions en D1 | Friction minimale, aucune dépendance e-mail, pas de crypto maison |
| Carte | **MapLibre GL** + tuiles **Protomaps** sur **R2** | Open-source, sans carte bancaire, modèles 3D ancrés au GPS |
| 3D | **ciblée** : modèles glTF légers (carte) + cartes à effet CSS 3D | Effet « wow » sans plomber la WebView Android |
| Mobile | **Capacitor** (Android) | Enrobe la même PWA ; iOS via PWA, natif différé |

Décisions structurantes tracées dans [`docs/adr/`](./docs/adr/).

## Structure du dépôt

```
swe_app/
├── CONTEXT.md              # Glossaire du domaine (source de vérité du vocabulaire)
├── docs/adr/               # Décisions d'architecture (0001 backend, 0002 PWA-first)
├── packages/shared/        # Domaine en TS : axes, calibration, géo, schémas zod (front+back)
├── apps/
│   ├── api/                # Worker Hono + D1 (Drizzle) + routes + auth
│   │   └── src/db/schema.ts   # ← le modèle de données
│   └── web/                # PWA React + Vite (carte, cartes joueurs)
└── mobile/                 # Capacitor (enrobage Android)
```

## Démarrage rapide

```bash
pnpm install

# 1) Base D1 (une fois) — crée la base et colle son id dans apps/api/wrangler.toml
pnpm --filter @actividom/api exec wrangler d1 create swe

# 2) Génère et applique les migrations en local
pnpm db:generate
pnpm db:migrate:local

# 3) Lance front (5173) + back (8787) en parallèle
pnpm dev
```

Secrets locaux : copier `apps/api/.dev.vars.example` → `apps/api/.dev.vars` et renseigner les clés OAuth.

> **Note auth** : `apps/api/src/auth.ts` et `src/middleware.ts` sont des squelettes balisés `⚠️ SKELETON`. En attendant le branchement complet de Better Auth (qui génère ses propres tables), les routes protégées acceptent un en-tête de dev `x-joueur-id` pour tester l'API.

## Carte gratuite à vie (Protomaps + R2)

`MapView.tsx` pointe sur les tuiles de démo MapLibre. Pour la prod sans coût :
1. Extraire un `.pmtiles` de la Guadeloupe (outil `pmtiles` + extrait OSM).
2. L'uploader sur R2 (`wrangler r2 bucket create swe-tiles`).
3. Servir via le Worker et basculer le `style` MapLibre dessus.

## Déploiement (Cloudflare)

- Front : **Cloudflare Pages** (build `apps/web`).
- API : **Workers** (`pnpm --filter @actividom/api deploy`).
- DB : **D1** (`pnpm db:migrate:remote`).
- Android : `pnpm --filter @actividom/web build` puis dans `mobile/` : `pnpm add:android && pnpm sync && pnpm open:android`.

## Feuille de route

**MVP** : auth sociale · terrains (nature d'accès + éclairage) · séances + inscription · cartes joueurs + notation/calibration · alertes géo + push · carte MapLibre.

**Phase 2** : répertoire complet institutions/contacts · stockage des autorisations (PDF/photo sur R2, validité, statuts) · isochrones réelles (si dépendance acceptée) · modèles 3D avancés (avatars, mini-stade via R3F) · app iOS native (si l'on accepte les 99 $/an Apple).

## Documentation

- [`CONTEXT.md`](./CONTEXT.md) — glossaire du domaine.
- [`docs/adr/0001-typescript-workers-d1.md`](./docs/adr/0001-typescript-workers-d1.md) — pourquoi TS et pas Python.
- [`docs/adr/0002-pwa-first-gratuit-a-vie.md`](./docs/adr/0002-pwa-first-gratuit-a-vie.md) — PWA d'abord, pérenne et gratuit.
