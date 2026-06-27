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
