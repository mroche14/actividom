# Autonomie Cloudflare — ce dont la boucle a besoin

> La boucle peut créer/migrer/déployer **toute seule** dès qu'elle a un **token Cloudflare** dans l'environnement. Sans lui, les tâches P9 (déploiement) et P5.1 (tuiles R2) restent `[blocked]`. Les secrets ne sont **jamais** commités : en local dans `apps/api/.dev.vars`, en prod via `wrangler secret put`.

## À me fournir (toi seul peux le faire)

| # | Élément | Variable d'env | Qui | Note |
|---|---|---|---|---|
| 1 | **Account ID** Cloudflare | `CLOUDFLARE_ACCOUNT_ID` | toi | Tableau de bord → Workers & Pages → à droite. |
| 2 | **API Token** Cloudflare | `CLOUDFLARE_API_TOKEN` | toi | Scopes ci-dessous. C'est LA clé de l'autonomie. |
| 3 | **R2 activé** sur le compte | — | toi | R2 → « Enable ». Peut demander une carte bancaire même si l'usage reste gratuit (caveat « gratuit à vie »). Sans R2, P5.1 reste bloqué. |
| 4 | **Google OAuth** (id + secret) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | toi | Google Cloud Console → « OAuth client » (Web). **Gratuit.** Redirect URI fournie par moi. |
| 5 | *(optionnel)* **Apple OAuth** | `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET` | toi | « Sign in with Apple » exige l'Apple Developer Program (99 $/an). **Différé** par défaut — Google suffit. |
| 6 | *(optionnel)* **Domaine** | — | toi | Sinon on reste sur `*.pages.dev` / `*.workers.dev` (gratuits). |

### Scopes exacts du token (#2)

Compte → (le tien) → permissions :
- **Workers Scripts** : Edit
- **D1** : Edit
- **Workers R2 Storage** : Edit
- **Cloudflare Pages** : Edit
- *(si domaine custom)* Zone **Workers Routes** : Edit

## Ce que je génère/fais moi-même (pas besoin de toi)

- **`BETTER_AUTH_SECRET`** : je génère une chaîne aléatoire et la pose en secret.
- **Clés VAPID** (Web Push) : je les génère (`web-push generate-vapid-keys`). La **publique** est servie au front via `GET /api/push/public-key` (= `applicationServerKey`, pas un secret). La **privée** est un secret Worker : `apps/api/.dev.vars` en dev, `wrangler secret put VAPID_PRIVATE_KEY` en prod. Jamais commitées (seuls des placeholders dans `apps/api/.dev.vars.example`).
- **Base D1** : `wrangler d1 create swe` + je colle l'`id` dans `wrangler.toml` + migrations.
- **Bucket R2** `swe-tiles` (si R2 activé), **déploiement Worker** et **Pages**, **`wrangler secret put`**.

## Où poser les valeurs

- **Local** : copier `apps/api/.dev.vars.example` → `apps/api/.dev.vars` (ignoré par git) et y mettre les valeurs.
- **Pour la boucle** : exporter `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_API_TOKEN` dans le shell qui lance la boucle (wrangler les lit automatiquement).
- **Prod** : `pnpm --filter @actividom/api exec wrangler secret put NOM_DU_SECRET`.

## TL;DR — le minimum pour démarrer le déploiement autonome

1. `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (scopes ci-dessus) → débloque D1, Worker, Pages.
2. R2 activé → débloque les tuiles de carte.
3. `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` → débloque le login.

Le reste (secrets auth/push, bases, buckets, déploiements), je m'en charge.
