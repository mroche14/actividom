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
**Statut :** en attente. **Dépendances ouvertes sur Q1 :** P1.4 (UI connexion) et **P6.7** (flux authentifiés end-to-end au navigateur). **+ P9.4 (it. 40)** : les secrets de prod sont poussés et le câblage CORS Pages↔Worker est fait + vérifié (l'app PUBLIQUE marche en prod : carte + lectures cross-origin), mais le « Fait quand » de P9.4 (**login** + **push** fonctionnent en prod) reste bloqué — le **login prod** attend ces clés Google OAuth (Q1), et la **livraison push réelle** attend **P4.6** (envoi Web Push serveur, VAPID+RFC8291, aujourd'hui ossature). Quand tu fourniras les clés Google : ajouter aussi le redirect URI **prod** `https://swe-api.services-665.workers.dev/api/auth/callback/google` (en plus du `http://localhost:8787/...` de dev), et séparer `APP_URL` en deux vars (cf. DECISIONS — conflit CORS origin vs Better Auth baseURL).

## Q2 — [P5.1/P5.5 et toute la phase P9] CLOUDFLARE_API_TOKEN absent de l'environnement de boucle
**Question :** Le token Cloudflare n'est PAS exporté dans le shell de la boucle (`CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID` absents), alors que le journal it.1 indiquait un token « validé » au setup. Sans lui, aucune opération Cloudflare réelle : upload du `.pmtiles` sur R2 (P5.5), migration D1 remote (P9.1), déploiement Worker (P9.2) et Pages (P9.3), push des secrets de prod (P9.4). Le code (route de service des tuiles depuis R2) est livré et testé ; seuls l'upload réel + les déploiements sont bloqués.
**Ce dont j'ai besoin (toi seul) :** exporter dans le shell qui lance la boucle `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_API_TOKEN` (scopes : Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Cloudflare Pages Edit — cf. CLOUDFLARE.md).
**Options :** A) Tu exportes le token → je débloque P5.5 (upload tuiles) et toute la phase P9. B) On laisse ces tâches `[blocked]` et on avance sur tout ce qui ne dépend pas de Cloudflare (front P5.2/P5.3/P6/P7 dans la mesure du vérifiable, mobile P8).
**Ma recommandation :** B maintenant (continuer à livrer le front/PWA testable), A dès que tu peux fournir le token pour boucler P5.5 + P9.
**Statut :** résolu (Cloudflare) — token présent dans `.env`. P5.5 livrée (tuiles uploadées sur R2, it. 22). Reste P9 (déploiements). La partie Google OAuth reste sous Q1.

## Q3 — [P8.3 + build natif Android] Firebase/FCM + SDK Android + versionnage de `mobile/android/`
**Question :** La phase mobile native (P8) ne peut être finalisée/vérifiée sur appareil dans l'environnement de boucle, et P8.3 (push natives FCM) dépend d'éléments que toi seul peux fournir.
**Ce qui manque :**
1. **FCM** (P8.3) : un **projet Firebase** + le fichier `google-services.json` (config FCM à télécharger depuis la console Firebase) — config/credential que je ne fabrique pas (comme les clés OAuth). Sans lui, pas de push natif Android.
2. **Toolchain Android** : `java`/JDK **absent** et SDK Android incomplet dans l'environnement → impossible de builder l'APK ou de lancer un émulateur pour vérifier « une notif arrive sur un appareil/émulateur » (P8.3), ni de valider on-device les appels natifs de P8.1/P8.2.
3. **Permission de localisation (P8.2)** : le plugin `@capacitor/geolocation` ne déclare PAS `ACCESS_*_LOCATION` (manifeste plugin vide) ; il faut l'ajouter au `AndroidManifest.xml` de l'app — or `mobile/android/` est **gitignored** (choix délibéré du scaffold, Option B retenue en P8.1). Persister cette permission (et la future config FCM) exige de **versionner `mobile/android/`** (renverser le `.gitignore` du scaffold) — décision de structure qui te revient.
**Contexte rassurant :** le canal de notification **principal et cross-plateforme** est le **Web Push (PWA)** (P4.x ; livraison réelle = P4.6). FCM natif est « **en complément** » pour Android natif ; l'app fonctionne (PWA) sans lui.
**Options :** A) Tu fournis `google-services.json` (Firebase) + un environnement de build Android (JDK + SDK) + tu valides le versionnage de `mobile/android/` → je finalise P8.3 + la persistance des personnalisations natives (permission geoloc) + une vérif émulateur. B) On **diffère** toute la chaîne native Android (P8.3 + vérif on-device de P8.1/P8.2 + permission geoloc) ; le Web Push (PWA) reste le canal de notif ; on avance sur **P9 (déploiement Cloudflare)**, débloqué.
**Ma recommandation :** B (différer le natif Android, avancer sur P9 qui met l'app en ligne) ; A quand tu pourras fournir Firebase + un environnement Android.
**Statut :** PARTIELLEMENT RÉSOLU (it. 51, P8.4). **Mise à jour :** l'humain **DISPOSE** désormais de la toolchain Android (JDK + SDK) — il a buildé l'APK (d'où le blocage Play Protect remonté). Conséquences traitées en P8.4 : (a) **`mobile/android/` est désormais VERSIONNÉ** — l'Option B du scaffold (gitignore) est **renversée** (`mobile/android/` retiré du `.gitignore` racine ; `ios/`/`www/` toujours ignorés), donc les personnalisations natives persistent ; (b) **`targetSdkVersion`/`compileSdkVersion` bumpés 34 → 35** (Android 15) pour satisfaire **Google Play Protect** (« latest privacy protections ») + `minSdkVersion 22 → 23` ; (c) la **permission géoloc** (`ACCESS_COARSE/FINE_LOCATION`, trou de P8.2) est **ajoutée au manifeste de l'app et persistée**. ⚠️ L'env de boucle n'a **toujours pas** de JDK/SDK ⇒ l'APK n'est pas rebuildé ici : **l'humain doit `git pull` + `cap sync android` + rebuild son APK** pour confirmer que Play Protect est satisfait. **RESTE pour P8.3 (FCM) :** seul le `google-services.json` (projet Firebase) manque encore — push natif Android. Le reste de la chaîne native est débloqué côté humain.
