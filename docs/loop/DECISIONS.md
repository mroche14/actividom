# DÉCISIONS — réponses faisant autorité

> Réponses de l'humain aux ambiguïtés. La boucle lit ce fichier avant de choisir une tâche. Les grands choix d'architecture sont dans `docs/adr/` et le vocabulaire dans `CONTEXT.md` ; ici, les détails d'implémentation tranchés.

- **Gestionnaire de paquets :** pnpm (workspaces). Ne pas changer.
- **Runner de tests :** Vitest (rapide, ESM, marche pour shared/api/web).
- **Pas de React Three Fiber au départ :** 3D = MapLibre (carte) + CSS 3D (carte joueur). R3F seulement si scènes 3D autonomes ultérieures (décision « 3D ciblée »).
- **Échelle de notation :** chaque axe et le fair-play sont notés 1..5 par pair ; affichés en 0..99 sur la carte.
- **Seuil de calibration :** 3 notes de pairs distincts (`CALIBRATION_THRESHOLD`).
- **Jauge de séance :** indicative, ne bloque jamais une inscription.
- **iOS :** pas d'app native pour l'instant — PWA + push Web (ADR 0002).
- **Langue de l'UI et des commentaires :** français.
- **Credentials Cloudflare :** présents dans `.env` racine (token + account + R2 S3). Pour les opérations wrangler, charger via `set -a; . ./.env; set +a`. (Q2 résolue côté Cloudflare ; Google OAuth reste à fournir → Q1.)
- **URL Worker prod :** `https://swe-api.services-665.workers.dev` (déployée P9.2). **Donnée publique (pas un secret).** Sert de `VITE_API_URL` au front (P9.3) et de base pour `APP_URL`/CORS (P9.4 : remplacer `APP_URL=http://localhost:5173` par l'URL Pages côté allow-origin CORS, et pointer Better Auth `baseURL` sur l'URL Worker).
- **URL Pages prod :** `https://swe-web-ctf.pages.dev` (projet Pages `swe-web`, déployée P9.3). ⚠️ Cloudflare a assigné le sous-domaine **`swe-web-ctf`** (suffixe `-ctf` ajouté automatiquement à la création, le sous-domaine `swe-web.pages.dev` n'a PAS été retenu) ⇒ l'URL canonique de prod est `https://swe-web-ctf.pages.dev`. **Donnée publique (pas un secret).** Build front avec `VITE_API_URL`=URL Worker et `VITE_PMTILES_URL=pmtiles://https://swe-api.services-665.workers.dev/tiles/guadeloupe.pmtiles` (URL pmtiles COMPLÈTE : `tileUrl()` dans `map.ts` utilise l'override **tel quel**, il n'interpole pas un gabarit `pmtiles://<BASE>/…`). Sera l'origine `APP_URL`/CORS à régler en P9.4 (remplacer `APP_URL=http://localhost:5173` par `https://swe-web-ctf.pages.dev`), avec le CORS Range cross-origin pour les tuiles R2 servies par le Worker.
