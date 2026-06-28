# QUESTIONS OUVERTES — en attente de l'humain

> La boucle écrit ici quand une tâche est ambiguë, puis s'arrête. L'humain répond dans `DECISIONS.md` et relance. Format ci-dessous.

<!-- Modèle :
## Q1 — [tâche concernée, ex. P4.4]
**Question :** …
**Options :** A) … B) … C) …
**Ma recommandation :** …
**Statut :** en attente
-->

## Q1 — [P1.4] Clés Google OAuth pour l'écran de connexion
**Question :** P1.4 (écran de connexion Google/Apple + état authentifié) a pour « Fait quand » : « le bouton lance le flux OAuth et l'app affiche le joueur connecté ». Ce critère n'est pas mécaniquement vérifiable sans identifiants OAuth réels. Or `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` sont absents (cf. `CLOUDFLARE.md` #4, journal it. 1), et le garde-fou interdit de fabriquer un secret. P1.4 reste bloquée tant que ces clés ne sont pas fournies.
**Ce dont j'ai besoin (toi seul peux le faire) :** créer un client OAuth « Web » dans Google Cloud Console (gratuit) et déposer les deux valeurs dans `.env` (racine) + `apps/api/.dev.vars`. Redirect URI à autoriser côté Google : `http://localhost:8787/api/auth/callback/google` (dev wrangler) et, plus tard, `<URL_prod>/api/auth/callback/google`. Apple reste différé (Apple Developer Program 99 $/an → exclu du « gratuit à vie », cf. ADR 0002).
**Options :**
- A) Tu fournis les clés Google maintenant → je débloque P1.4 et je construis l'UI + le flux complet.
- B) Je construis tout de suite l'UI de connexion + l'état authentifié en mode « mock » (sans flux réel), le bout-en-bout étant vérifié à réception des clés. (Ne clôt pas le « Fait quand » end-to-end.)
- C) Je laisse P1.4 bloquée et j'avance sur P2→P9 (qui ne dépendent pas d'OAuth) ; P1.4 sera débloquée dès réception des clés.
**Ma recommandation :** C (continuer à livrer le backend et le reste — beaucoup de valeur sans dépendre d'OAuth) + A dès que tu peux créer le client Google. B seulement si tu veux voir l'UI tôt.
**Statut :** en attente

## Q2 — [P5.1/P5.5 et toute la phase P9] CLOUDFLARE_API_TOKEN absent de l'environnement de boucle
**Question :** Le token Cloudflare n'est PAS exporté dans le shell de la boucle (`CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` absents), alors que le journal it.1 indiquait un token « validé » au setup. Sans lui, aucune opération Cloudflare réelle : upload du `.pmtiles` sur R2 (P5.5), migration D1 remote (P9.1), déploiement Worker (P9.2) et Pages (P9.3), push des secrets de prod (P9.4). Le code (route de service des tuiles depuis R2) est livré et testé ; seuls l'upload réel + les déploiements sont bloqués.
**Ce dont j'ai besoin (toi seul) :** exporter dans le shell qui lance la boucle `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_API_TOKEN` (scopes : Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Cloudflare Pages Edit — cf. CLOUDFLARE.md).
**Options :** A) Tu exportes le token → je débloque P5.5 (upload tuiles) et toute la phase P9. B) On laisse ces tâches `[blocked]` et on avance sur tout ce qui ne dépend pas de Cloudflare (front P5.2/P5.3/P6/P7 dans la mesure du vérifiable, mobile P8).
**Ma recommandation :** B maintenant (continuer à livrer le front/PWA testable), A dès que tu peux fournir le token pour boucler P5.5 + P9.
**Statut :** résolu (Cloudflare) — token présent dans `.env`. P5.5 livrée (tuiles uploadées sur R2, it. 22). Reste P9 (déploiements). La partie Google OAuth reste sous Q1.
