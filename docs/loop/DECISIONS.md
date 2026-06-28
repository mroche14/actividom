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
