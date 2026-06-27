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

## 2026-06-27 — Itération 2 (P0.5)
- **Quoi :** Mise en place du runner **Vitest 4** (gratuit/OSS) + premier test du domaine.
  - `vitest` ajouté en devDependency à la **racine** et dans **`@swe/shared`** (lockfile mis à jour).
  - Config **racine** `vitest.config.ts` : `test.projects: ["packages/*"]` (agrège chaque paquet en projet).
  - Config **par paquet** `packages/shared/vitest.config.ts` (`name:"shared"`, `include:["src/**/*.test.ts"]`).
  - Scripts `"test": "vitest run"` ajoutés à la racine **et** dans `@swe/shared`.
  - Test TDD `packages/shared/src/domain.test.ts` sur `noteGlobale` (cas 5×5→99, 5×3→59, fair-play ignoré).
  - Barrière verte : `pnpm -r typecheck` OK (4/5 projets) **et** `pnpm -r test` OK (1 fichier, **3 tests**).
- **Pourquoi :** Le « Fait quand » de P0.5 est littéralement `pnpm -r test` au vert. `pnpm -r` lance le script `test` de **chaque paquet** → il faut que `@swe/shared` expose `test`. La consigne demande aussi un **runner à la racine** (config + script `test` racine) pour `pnpm test` global. On verrouille `noteGlobale` tôt car c'est la règle la plus visible (le gros chiffre de la carte) : toute régression du barème cassera le test.
- **Appris / pièges :**
  - **Vitest 4 a supprimé `vitest.workspace.ts`** → la définition multi-projets passe par `test.projects` dans `vitest.config.ts`.
  - **`projects: ["packages/*"]` n'inclut un dossier que s'il contient SA propre config Vitest.** Un glob vers un dossier nu → erreur « No projects were found ». D'où la **config par paquet** (`packages/shared/vitest.config.ts`).
  - **Vitest remonte chercher une config** : sans config locale dans `packages/shared`, un `vitest run` lancé depuis ce dossier charge la config **racine** (root = racine du dépôt) et exécuterait les tests de TOUT le dépôt. La config locale **borne** la découverte au paquet → `pnpm -r test` reste correctement isolé par paquet. C'est le pattern à reprendre pour chaque futur paquet testé (api, web…).
  - **Imports en `.js` côté ESM** (`from "./domain.js"`) : Vite/Vitest résout bien `.js`→`.ts`, cohérent avec la convention du dépôt (`verbatimModuleSyntax`, moduleResolution `Bundler`).
  - Le fichier de test est sous `src/`, donc **typecheck par `tsc`** (include `["src"]`) : les types de `vitest` (devDep) couvrent `describe/it/expect`. Les `vitest.config.ts` sont hors `src/`, non typecheckés (normal).

## 2026-06-27 — Itération 3 (P0.6)
- **Quoi :** Tests unitaires des 5 fonctions pures du domaine, cas limites compris.
  - Étendu `packages/shared/src/domain.test.ts` : ajout des `describe` **`to99`** (bornes 0/5/1/3, prouvant l'arrondi) et **`calibrationStatut`** (autour du seuil 3 : 2→en_calibration, 3→calibree, +0 et 4) ; renforcé **`noteGlobale`** avec deux cas « axe absent compté 0 » (objet vide → 0 ; un seul axe à 5 → moyenne 5/5=1 → `to99(1)`=20).
  - Créé `packages/shared/src/geo.test.ts` : **`haversineKm`** (même point → 0 exact, symétrie `d(a,b)===d(b,a)`, 1° latitude ≈ 111.19 km via `toBeCloseTo`, monotonie) et **`rayonKmFromMinutes`** (60→35, 0→0, vitesse custom 30 min·40 km/h→20, défaut = `VITESSE_MOYENNE_KMH`).
  - Barrière verte : `pnpm -r typecheck` OK (4/5 projets) **et** `pnpm -r test` OK (**2 fichiers, 21 tests**). Aucun bug réel trouvé dans le domaine : les 5 fonctions étaient correctes, P0.6 = tests uniquement (pas de modif de `domain.ts`/`geo.ts`).
- **Pourquoi :** Le « Fait quand » de P0.6 exige que ces 5 fonctions aient des tests verts couvrant les cas limites. Ce sont les briques de barème (carte FIFA) et de matching géo (alertes) : on les verrouille avant de construire l'API par-dessus, pour qu'une régression future casse un test plutôt que le produit.
- **Appris / pièges :**
  - **Flottants → jamais d'égalité stricte.** La haversine renvoie des doubles : on utilise `toBeCloseTo`. Les rares `toBe` sont réservés aux valeurs exactes *par construction* — 0 (même point, `asin(0)=0`) et la **symétrie** `haversineKm(a,b)===haversineKm(b,a)` (même formule, signes au carré → résultat bit-à-bit identique).
  - **Repère 1° de latitude ≈ 111.19 km** (= `2·R·π/180`, R=6371). Utile comme test « à la main » d'une haversine.
  - **Axe absent = 0, pas « ignoré ».** `noteGlobale` somme via `axes[k] ?? 0` puis divise par **5** (toujours). Un objet partiel ne réduit donc PAS le diviseur : un seul axe à 5 donne 20 (et non 99). Test explicite pour qu'une refonte « moyenne des axes présents » soit détectée.
  - **Seuil de calibration inclusif (`>=`).** Le bug classique serait un `>` : on teste les deux côtés immédiats (2 vs 3) et on ancre l'assertion sur la constante `CALIBRATION_THRESHOLD`.
  - **Pas de nouvelle config.** Le pattern P0.5 (config Vitest par paquet, `include:["src/**/*.test.ts"]`) découvre automatiquement `geo.test.ts` : créer le fichier a suffi, `pnpm -r test` reste isolé par paquet.

## 2026-06-27 — Itération 4 (P0.7)
- **Quoi :** Workflow **CI GitHub Actions** `.github/workflows/ci.yml`, déclenché sur `push` (+ `pull_request` vers `main`). Un job `ci` sur `ubuntu-latest` : `actions/checkout@v4` → `pnpm/action-setup@v4` (version pnpm **déduite** du champ `packageManager` = `pnpm@11.3.0`, non figée) → `actions/setup-node@v4` (`node-version: 22`, `cache: pnpm`) → `pnpm install --frozen-lockfile` → `pnpm -r typecheck` → `pnpm -r test`. Steps nommés en français. Aucun secret requis (typecheck+test n'en ont pas besoin).
- **Pourquoi :** Le « Fait quand » de P0.7 = workflow présent et **valide**. La CI reflète exactement la barrière verte locale de la boucle (`pnpm -r typecheck` + `pnpm -r test`) pour qu'une régression poussée casse rouge sur GitHub avant d'atteindre `main`.
- **Appris / pièges :**
  - **Piège YAML `on:` → `True`.** En YAML 1.1 (ce que parse **PyYAML**), la clé nue `on` est interprétée comme le **booléen `True`**, pas la chaîne `"on"`. Une validation naïve `assert 'on' in d` échoue donc à tort. Validation réellement utilisée : `python3 -c "import yaml; d=yaml.safe_load(...); trigger=d.get('on', d.get(True)); assert 'push' in trigger; ..."` → sortie `YAML OK` (triggers `['push','pull_request']`, job `ci`, 6 steps). `act` **absent** de la machine (`command -v act` vide) — non installé, repli PyYAML 6.0.1 comme prévu.
  - **Ordre des steps non négociable :** `pnpm/action-setup` **avant** `setup-node`. Le `cache: pnpm` de `setup-node` cherche le binaire pnpm pour localiser son store ; si pnpm n'est pas encore installé, le step échoue (« Unable to locate executable file: pnpm »).
  - **Ne pas figer la version pnpm dans `action-setup`** : laisser le champ `packageManager` (`pnpm@11.3.0`) faire foi évite une divergence silencieuse entre CI et lockfile. `--frozen-lockfile` garantit que `pnpm-lock.yaml` (présent, à jour) fait autorité.
  - **Cohérence CI/local prouvée :** `pnpm -r typecheck` vert (3 paquets : shared, api, web) **et** `pnpm -r test` vert (2 fichiers, **21 tests** dans `@swe/shared`) relancés juste avant commit.

## 2026-06-27 — Itération 5 (P1.1)
- **Quoi :** Branché les **4 tables Better Auth** (`user`, `session`, `account`, `verification`) au schéma Drizzle et aux migrations D1.
  - Nouveau fichier `apps/api/src/db/auth-schema.ts` : transcription **fidèle** du schéma core de `better-auth@1.6.22` (le range `^1.1.0` a résolu vers **1.6.22** — pas 1.1.0). Config social-only, **sans plugin**, sans e-mail/mot de passe → exactement les 4 tables de base.
  - Ajout en tête de `schema.ts` : `export * from "./auth-schema";` → drizzle-kit (qui ne lit que `drizzle.config.ts` → `schema.ts`) **et** `getDb` (via `import * as schema`) voient les tables.
  - `pnpm --filter @swe/api db:generate` → **`migrations/0001_tough_speed.sql`** créée (+ `meta/0001_snapshot.json`, `meta/_journal.json` mis à jour). Elle contient **uniquement** les 4 `CREATE TABLE` d'auth (les 12 tables métier restent dans `0000`, intactes).
  - Barrière verte : `pnpm -r typecheck` OK (3 paquets), `pnpm -r test` OK (2 fichiers, **21 tests**). Tables métier `0000` **non touchées**.
- **Pourquoi :** « Fait quand » de P1.1 = `db:generate` inclut user/session/account (+verification) et typecheck vert. Better Auth gère SES tables ; on les matérialise en Drizzle pour que la même migration D1 porte auth + métier, sans dépendre d'une clé OAuth ni d'une DB vivante.
- **Option retenue : B (dérivation offline)** — le CLI officiel `@better-auth/cli` **n'est pas installé** (Option A aurait exigé un `npm install` réseau) et il introspecte une **instance** `auth`, or `auth.ts` n'expose qu'une **factory** `createAuth(env)`. La source du paquet figé est la vérité : recopiée depuis `@better-auth/core` › `src/db/get-tables.ts` (définition des champs) et **vérifiée** contre `dist/db/get-migration.mjs` (noms + types de colonnes).
- **Appris / pièges :**
  - **camelCase des colonnes, pas snake_case.** Better Auth nomme ses colonnes SQL avec le `fieldName` **camelCase** (`emailVerified`, `createdAt`, `userId`…) : prouvé par `get-migration.mjs` (`addColumn(fieldName, …)`, `c.name === fieldName`). Surtout, l'**adaptateur Drizzle résout les colonnes via la clé de propriété** (`getFieldName` → `fields[field].fieldName || field`) : renommer en snake_case casserait l'accès runtime de P1.2. On **s'écarte donc volontairement** du snake_case des tables métier — documenté en tête de `auth-schema.ts`.
  - **Mapping sqlite** (depuis `get-migration.mjs`) : `string`→`text`, `boolean`→`integer{mode:"boolean"}`, `date`→`integer{mode:"timestamp"}` (Better Auth manipule des `Date`), `id`→`text`. Défauts (`createdAt`/`updatedAt`/`emailVerified`) posés côté ORM via `$defaultFn` (Better Auth les fournit lui-même) → **aucun `DEFAULT` SQL**, ce qui colle à la migration native sqlite de Better Auth.
  - **Piège factory-vs-instance (pour P9.1) :** le CLI `generate` veut une instance `auth` statique exportée ; `auth.ts` n'a qu'une factory (dépend de `env`). Pour utiliser le CLI plus tard il faudrait un fichier de config exportant une instance avec les **mêmes** options (mêmes social providers conditionnels). Non créé ici (Option B suffit, zéro réseau).
  - **Piège extension `.js` + drizzle-kit :** le ré-export `export * from "./auth-schema.js"` **casse** `db:generate` (loader CJS de drizzle-kit : `Cannot find module './auth-schema.js'`, il ne réécrit pas `.js`→`.ts` pour cet import imbriqué). Corrigé en **import sans extension** (`"./auth-schema"`) : valide car `moduleResolution: "Bundler"` rend l'extension optionnelle côté tsc — typecheck reste vert. À reprendre pour tout futur ré-export chargé par drizzle-kit.
  - **Pour P1.2/P9.1 :** les FK `session.userId`/`account.userId` → `user(id)` sont `ON DELETE cascade`. Pas de FK posée de `joueur.id` vers `user.id` (table métier `0000` figée, hors-scope) — le lien `joueur.id = user.id` reste applicatif (création du profil = P1.3). Aucun middleware/route auth ajouté ici (P1.2).

## 2026-06-27 — Itération 6 (P1.2)
- **Quoi :** Remplacé l'extraction DEV `x-joueur-id` de `requireJoueur` par l'**extraction de session Better Auth**. Le middleware lit l'instance auth depuis le contexte (`c.get("auth") ?? createAuth(c.env)`), appelle `await auth.api.getSession({ headers: c.req.raw.headers })` : `null` → `401 { error:"Non authentifié" }` ; sinon `c.set("joueurId", result.user.id)` puis `next()`. Contrat de sortie (`joueurId`) **inchangé** → routes existantes non régressées.
  - **1er harnais de test de l'API** : `apps/api/vitest.config.ts` (`name:"api"`, `include:["src/**/*.test.ts"]`, calqué sur `@swe/shared`), script `"test":"vitest run"` + devDep `vitest@^4.1.9` dans `apps/api/package.json`, `pnpm install` (lockfile mis à jour).
  - **Test d'intégration** `apps/api/src/middleware.test.ts` : monte un mini-app Hono qui injecte une **auth stub** dans le contexte puis applique le VRAI `requireJoueur` sur `GET /protege`. Deux cas exercés via `app.request(...)` : `getSession→null` ⇒ **401** ; `getSession→{user:{id:"u_123"}}` ⇒ **200** + `joueurId==="u_123"`.
  - Barrière verte : `pnpm -r typecheck` OK (4 paquets) ; `pnpm -r test` OK — **api 2 tests** + **shared 21 tests**. (RED initial constaté : avec l'ancien middleware le cas « session présente » renvoyait 401 → bascule au vert après refacto.)
- **Pourquoi :** « Fait quand » de P1.2 = 401 sans session, `joueurId` posé avec session, test d'intégration vert — littéralement démontré par les deux assertions. On retire le chemin `x-joueur-id` (DEV) au profit de la vraie frontière d'auth.
- **Design d'injection retenu :** middleware racine dans `index.ts` (`c.set("auth", createAuth(c.env))`) → **source unique** partagée par le handler `/api/auth/*` (`(c.get("auth") ?? createAuth(c.env)).handler(...)`) et par `requireJoueur`. Type : `Variables.auth?: Auth` (import **type-only**, `verbatimModuleSyntax` → pas de cycle runtime entre `types.ts` et `auth.ts`). Le fallback `?? createAuth(c.env)` garantit le type non-optionnel ET le fonctionnement même si l'ordre des middlewares change. En test, on **n'injecte que le stub** dans le contexte — aucune vraie instance Better Auth créée.
- **Stratégie de test (et ses limites) :** on stube **uniquement** `auth.api.getSession` (cast `as unknown as Auth` sur un objet `{api:{getSession}}`), donc **zéro réseau, zéro D1, zéro clé OAuth, zéro session signée**. Déterministe et gratuit/offline. Vitest (esbuild) ne typecheck pas → le RED a tourné avant même l'ajout du type ; le typage est validé séparément par `pnpm -r typecheck`.
- **Appris / pièges :**
  - **Cycle d'import type-only sûr.** `types.ts import type { Auth } from "./auth.js"` et `auth.ts import type { Env } from "./types.js"` se croisent, mais `verbatimModuleSyntax:true` **efface** les imports `type` → aucune dépendance circulaire à l'exécution, typecheck vert.
  - **Bonus glob racine NON appliqué (volontaire).** `apps/web` n'a ni script `test` ni config vitest : étendre `test.projects` racine à `["packages/*","apps/*"]` ferait scanner `apps/web` par `pnpm test` (racine) et risquerait un rouge. La barrière `pnpm -r test` (qui n'invoque que les paquets ayant un script `test`) couvre déjà le test api → bonus écarté pour ne pas casser `main`.
  - **NOTE pour P2.1 :** tester les **routes CRUD** (terrains/séances/...) exige une **vraie D1 de test**, pas un stub de frontière. Décision à prendre en P2.1 entre `@cloudflare/vitest-pool-workers` (D1 Miniflare, fidèle au runtime Workers) et un shim `better-sqlite3` (plus léger) — les deux sont open-source/gratuits/offline. Le harnais vitest api posé ici est le socle ; il faudra y ajouter un setup de migration sur la D1 de test.
