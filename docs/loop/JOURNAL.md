# JOURNAL DE BOUCLE — SWE

> Append-only. La prochaine itération n'a PAS ton contexte de conversation : écris le **pourquoi**, pas seulement le quoi. Une entrée par itération, la plus récente en bas.

---

## 2026-06-27 — Itération 0 (mise en place, humain)
- **Quoi :** Scaffold du monorepo (shared/api/web/mobile), modèle Drizzle (12 tables), domaine partagé, PWA + carte FIFA, doc (CONTEXT.md, ADR 0001/0002). Kit de boucle créé (PROMPT, BACKLOG, ce journal, OPEN-QUESTIONS, DECISIONS, CLOUDFLARE) + tracker HTML.
- **Pourquoi :** Préparer une construction autonome en boucle, une tâche à la fois, qui demande à l'humain en cas d'ambiguïté.
- **Appris :** `typecheck` vert sur les 3 paquets et migration D1 générée — la base est saine pour démarrer le backlog à P0.4.

## 2026-06-27 — Itération 1 (provisionnement infra, humain)
- **Quoi :** Token Cloudflare validé (compte Services@dynovant.com). Créé la base **D1 `swe`** (`database_id 430c7f66-66db-4feb-98ce-91add0272304`, déjà câblé dans `apps/api/wrangler.toml`) et le bucket **R2 `swe-bucket`** (binding `TILES` aligné). Généré `BETTER_AUTH_SECRET` + clés VAPID dans `.env` (racine, gitignored). `git init` + premier commit (`61df897`), arbre propre. P0.4 fait.
- **Pourquoi :** Débloquer P9 (déploiement) et P4/P5 (push, tuiles) côté infra avant de lancer la boucle.
- **Appris / pièges :**
  - **R2 déjà activé** sur le compte (pas de blocage carte bancaire).
  - Les secrets sont dans `.env` à la **racine**, mais `wrangler dev` lit `apps/api/.dev.vars`, PAS le `.env` racine → pour le dev local, **mirrorer** `BETTER_AUTH_SECRET` / `VAPID_*` / `GOOGLE_*` dans `apps/api/.dev.vars` (à faire en P1.1). En prod : `wrangler secret put`.
  - `GOOGLE_CLIENT_ID/SECRET` encore vides → P1.4 (UI login) reste `[blocked]` tant qu'ils ne sont pas fournis ; tout le reste avance.
  - Base D1 créée mais **pas encore migrée en remote** (les tables Better Auth n'existent pas encore) → P9.1 fera `db:migrate:remote` après P1.1.
  - wrangler 3.114 (v4 disponible) — OK pour l'instant.
