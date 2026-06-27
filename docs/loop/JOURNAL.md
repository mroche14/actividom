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
