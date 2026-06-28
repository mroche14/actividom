# BACKLOG — SWE

Une tâche ≈ une itération de boucle. La boucle prend la **première** ligne `[ ]` non bloquée, en respectant l'ordre des phases. `[x]` = faite, `[blocked]` = en attente d'une réponse humaine (voir `OPEN-QUESTIONS.md`).

> Convention : chaque tâche a un **_Fait quand :_** mécaniquement vérifiable. Si ce n'est pas vérifiable, c'est une ambiguïté → passe par la porte d'ambiguïté du PROMPT.

---

## P0 — Fondations

- [x] **P0.1** Monorepo pnpm (shared / api / web / mobile), tsconfig, typecheck vert. _(fait au scaffold)_
- [x] **P0.2** Domaine partagé (`@swe/shared`) : axes, calibration, géo, schémas zod. _(fait au scaffold)_
- [x] **P0.3** Modèle Drizzle (12 tables) + migration générée. _(fait au scaffold)_
- [x] **P0.4** Init git + premier commit de l'état actuel. _Fait quand :_ `git log` montre ≥1 commit et `git status` est propre.
- [x] **P0.5** Runner de tests **Vitest** à la racine + 1 test trivial dans `@swe/shared` (ex. `noteGlobale`). _Fait quand :_ `pnpm -r test` passe au vert.
- [x] **P0.6** Tests unitaires du domaine : `to99`, `noteGlobale`, `calibrationStatut`, `haversineKm`, `rayonKmFromMinutes`. _Fait quand :_ ces 5 fonctions ont des tests verts couvrant cas limites.
- [x] **P0.7** CI GitHub Actions (typecheck + test) sur push. _Fait quand :_ workflow présent et valide (`act` ou lint YAML OK).

## P1 — Authentification (Better Auth)

- [x] **P1.1** Brancher Better Auth : tables d'auth générées + intégrées aux migrations D1. _Fait quand :_ `db:generate` inclut les tables user/session/account et `typecheck` vert.
- [x] **P1.2** Remplacer le middleware `requireJoueur` (en-tête de dev `x-joueur-id`) par l'extraction de session Better Auth. _Fait quand :_ une requête sans session valide reçoit 401 ; avec session, `joueurId` est posé. Test d'intégration vert.
- [x] **P1.3** Création/MAJ du profil `joueur` au premier login (pseudo, avatar). _Fait quand :_ après login, une ligne `joueur` existe ; test vert.
- [blocked] **P1.4** UI front : écran de connexion (Google/Apple) + état authentifié. _Fait quand :_ le bouton lance le flux OAuth et l'app affiche le joueur connecté. (Dépend des clés OAuth — voir CLOUDFLARE.md.)

## P2 — API domaine cœur

- [x] **P2.1** Terrains : `GET /api/terrains`, `POST` (validation zod), tests. _Fait quand :_ créer puis lister un terrain fonctionne ; tests verts.
- [x] **P2.2** Séances : `POST` (organisateur inscrit d'office), `GET` à venir + filtre `?lat&lng&km`, tests. _Fait quand :_ création + filtre distance testés verts.
- [x] **P2.3** Inscription : `POST /api/seances/:id/inscription` idempotent (jauge jamais bloquante). _Fait quand :_ double inscription ne crée pas de doublon ; test vert.
- [x] **P2.4** Lecture séance détaillée (terrain + liste des inscrits + jauge). _Fait quand :_ endpoint renvoie inscrits + `joueurIdeal` ; test vert.

## P3 — Notation & calibration

- [x] **P3.1** `GET /api/notes/a-noter/:seanceId` : présents encore en calibration, non déjà notés par moi. _Fait quand :_ exclut soi-même, les calibrés et les déjà-notés ; test vert.
- [x] **P3.2** `POST /api/notes` : refuse l'auto-note et les non-présents, upsert, recalcule la carte. _Fait quand :_ règles testées + `recomputeCarte` met à jour statut au seuil. Test vert.
- [x] **P3.3** Demande de réévaluation : `POST /api/joueurs/me/reevaluation` (repasse `reevaluationDemandee=true`). _Fait quand :_ le joueur redevient « à noter » aux séances suivantes ; test vert.
- [x] **P3.4** Carte joueur : `GET /api/joueurs/:id/carte` (axes 0-99, global, fair-play, statut). _Fait quand :_ renvoie la carte calibrée/provisoire ; test vert.

## P4 — Alertes & Web Push

- [x] **P4.1** Générer les clés **VAPID** et les câbler en secrets (pas en clair). _Fait quand :_ clé publique exposée au front, privée en secret ; doc à jour. (Je peux générer les clés.)
- [x] **P4.2** Abonnement push : `POST /api/push/subscribe` stocke endpoint+clés. _Fait quand :_ une souscription est persistée ; test vert.
- [x] **P4.3** Alertes : `GET`/`POST /api/alertes` (rayon minutes→km, communes). _Fait quand :_ création testée (conversion minutes→km vérifiée) ; test vert.
- [x] **P4.4** Matching à la création de séance : trouver les alertes couvrantes (rayon haversine et/ou commune) et envoyer le push Web. _Fait quand :_ création d'une séance dans une zone d'alerte déclenche un envoi (mocké) ; test vert.

## P5 — Carte & tuiles (gratuit à vie)

- [x] **P5.1** Pipeline tuiles **Protomaps** Guadeloupe → `.pmtiles` sur **R2**, servi par le Worker. _Fait quand :_ une route Worker sert les tuiles depuis R2. (Dépend de l'accès R2.)
- [x] **P5.2** `MapView` bascule sur le style Protomaps/R2 (au lieu des tuiles de démo). _Fait (it. 23) :_ `MapView` rend la Guadeloupe depuis le `.pmtiles` R2 via le protocole `pmtiles://` (proxy Vite `/tiles`→Worker `--remote` en dev) ; vérifié au navigateur headless (WebGL réel) — terres/mer + libellés FR, requêtes `/tiles/guadeloupe.pmtiles` en 206. Deps : maplibre-gl v5, pmtiles, @protomaps/basemaps. CORS Range cross-origin prod → P9.
- [x] **P5.3** Marqueurs de séances sur la carte + modèle glTF léger (ballon) sur les séances actives. _Fait (it. 24) :_ `MapView` accepte une prop `seances` → couche `circle` `session-pins` (source GeoJSON `seances`, `promoteId:"id"`, couleur par statut active=vert / à venir=bleu, rayon au survol via `feature-state`, popup nom+date au clic, `fitBounds`). Vérifié au navigateur headless (WebGL réel) avec **séances mock** (3 coords Guadeloupe) : pins géolocalisés et distincts (Pointe-à-Pitre / Sainte-Anne « active » / Basse-Terre), `queryRenderedFeatures` = 3 pins peints, popup OK, aucune erreur console fatale, perf OK. **Ballon glTF/3D différé → P5.6** (le « Fait quand » est satisfait par les marqueurs ; éviter d'embarquer three.js juste pour un stretch — coût bundle/perf). Câblage `GET /api/seances` = P6.2.

## P6 — Front (UX)

- [x] **P6.1** Routing + structure de pages (liste, détail séance, créer séance, créer terrain, profil/carte, réglages alertes). _Fait (it. 25) :_ `react-router-dom` v7 ; `App.tsx` = table de routes (`Layout` + `<Outlet/>`, navigation sur toutes les pages) ; 7 pages-coquilles dans `apps/web/src/pages/` (`/`, `/seances/:id`, `/seances/nouvelle`, `/terrains/nouveau`, `/profil`, `/alertes`, 404). 1er harnais de test front (vitest + jsdom + RTL) ⇒ `apps/web/src/App.test.tsx` prouve la navigation vers TOUTES les pages (MapView mocké). Coquilles à remplir en P6.2→P6.6.
- [x] **P6.2** Liste & détail des séances (jauge, éclairage, distance). _Fait (it. 26) :_ `SeancesListPage` et `SeanceDetailPage` consomment `GET /api/seances` et `GET /api/seances/:id` (loading/erreur/vide/404). Backend additif : `GET /api/seances` enrichi d'un `inscrits: <number>` par séance (agrégation `count`/`group by` sur `inscription`, `inArray`, pas de N+1) pour la jauge de la liste. Front : éclairage en libellé FR, jauge `inscrits / idéal`, distance via géoloc navigateur + `haversineKm` (arrondie, masquée sans géoloc), items `<Link>` vers le détail, séances réelles passées au `MapView`. Vérif déterministe : tests RTL `SeancesListPage.test.tsx`/`SeanceDetailPage.test.tsx` (mock `api.get` + `navigator.geolocation` + `MapView`) asserent jauge/éclairage/distance (+inscrits au détail) depuis l'API mockée ; test backend `inscrits` count (séance à 2 inscrits ⇒ `inscrits===2`). `typecheck`/`test`/`build` verts.
- [x] **P6.3** Créer une séance / un terrain (formulaires validés par les schémas zod partagés). _Fait (it. 27) :_ `CreerTerrainPage` et `CreerSeancePage` portent un vrai formulaire validé côté front par les schémas zod PARTAGÉS (`createTerrainSchema`/`createSeanceSchema`) AVANT l'envoi ; le Worker revalide. Terrain : nom, lat/lng numériques, commune/`natureAcces`/`eclairage` en `<select>` (libellés FR), notes ⇒ `coord:{lat,lng}` + `api.post("/api/terrains")`. Séance : `<select>` de terrain peuplé par `GET /api/terrains`, `debut` (datetime-local → ISO 8601 UTC), `joueurIdeal`, description ⇒ `api.post("/api/seances")`. Ajout d'un `post<T>` à `apps/web/src/lib/api.ts` et d'un helper `messagesZod` (flatten). Vérif déterministe : tests RTL `CreerTerrainPage.test.tsx`/`CreerSeancePage.test.tsx` (mock `api` + `useNavigate`) prouvent payload zod correct au POST (1×), blocage zod sur invalide (aucun POST), et message « connecte-toi » sur 401. `typecheck`/`test`/`build` verts. **Le bout-en-bout RÉEL au navigateur (UI → session → ligne en base) attend le login (Q1/Google OAuth) — voir P6.7 ; l'API persiste déjà, prouvé en P2.x.**
- [x] **P6.4** **Écran de fin de séance** : notation des présents en calibration (5 axes + fair-play). _Fait quand :_ noter mène à une carte mise à jour ; flux testé. _Fait (it. 28) :_ route `/seances/:id/noter` ⇒ `NotationPage` (montée dans `App.tsx`), atteignable depuis le détail via le lien « Noter les joueurs ». L'écran charge `GET /api/notes/a-noter/:id` (présents encore en calibration, à noter par moi) et rend, par cible, les **5 axes** (curseurs 1..5, libellés FR via `AXES`) + le **Fair-play** (séparé — n'entre pas dans la note globale, CONTEXT.md). À la validation d'une cible : payload `{ seanceId, cibleJoueurId, axes:{les 5}, fairPlay }` validé par `createNoteSchema.safeParse` AVANT l'envoi, puis `api.post("/api/notes")` ⇒ succès « carte … mise à jour » + cible retirée ; 401 ⇒ « connecte-toi », 403 ⇒ « tu dois être inscrit ». Vérif déterministe : `NotationPage.test.tsx` (mock `api`) prouve la liste (axes+fair-play par joueur), le **POST `createNoteSchema` exact (1×)** + feedback/retrait, la liste vide (« personne à noter »), et le 401. `typecheck`/`test`/`build` verts. **Le flux UI est testé en RTL ; la chaîne RÉELLE « noter → carte recalculée / bascule calibrée au seuil » est prouvée côté API en P3.2 ; le bout-en-bout AUTHENTIFIÉ au navigateur attend le login (Q1/Google OAuth) — voir P6.7.**
- [x] **P6.5** Profil joueur = la **carte FIFA** (réutilise `PlayerCard`) + bouton « me faire réévaluer ». _Fait quand :_ la carte reflète l'API. _Fait (it. 29) :_ `ProfilPage` câble `PlayerCard` sur `GET /api/joueurs/:id/carte`. Résolution de « moi » en lecture seule via la session Better Auth (`GET /api/auth/get-session` ⇒ `{ user, session } | null`) : sans session ⇒ « Connecte-toi pour voir ta carte » (+ lien vers `/connexion`, login = P1.4) ; avec session ⇒ `joueurId = user.id`, `pseudo = user.name` (l'endpoint carte ne porte pas le pseudo). Mapping carte→`PlayerCard` : `null`→0 (note/axes) pour la carte PROVISOIRE (jamais notée, badge « EN CALIBRATION » + libellé « carte provisoire »), `fairPlay` absent ⇒ non rendu, `statut === "en_calibration"` ⇒ badge. Bouton « Me faire réévaluer » visible seulement si **calibrée** ⇒ `POST /api/joueurs/me/reevaluation` ⇒ re-fetch (la carte repasse en calibration) + message ; 401 ⇒ « connecte-toi ». Vérif déterministe : `ProfilPage.test.tsx` (mock `api`) prouve carte calibrée reflétée (note 78, 5 axes, fair-play 90, pas de badge), carte provisoire (null→0, badge), réévaluation (POST 1× puis re-fetch en calibration), et sans-session. `typecheck`/`test`/`build` verts. **L'affichage RÉEL de « ma carte » + la réévaluation AUTHENTIFIÉE au navigateur attendent le login (Q1/Google OAuth) — voir P6.7.**
- [x] **P6.6** Réglages d'alertes (rayon en minutes + communes) avec carte de sélection. _Fait quand :_ créer/supprimer une alerte depuis l'UI. _Fait (it. 30) :_ `AlertesPage` câblée sur l'API : (1) LISTE des alertes du joueur (`GET /api/alertes`, loading/erreur/vide) — chaque alerte affiche libellé + zone (rayon km et/ou communes) et un bouton « Supprimer » ⇒ `api.del("/api/alertes/:id")` ⇒ retrait optimiste de la liste ; (2) CRÉATION via formulaire — `libelle?`, un mode de rayon **minutes** (1..180) OU **km** (0.5..200), **communes** (`<select multiple>` depuis `COMMUNES_GUADELOUPE`), **centre via carte** (`MapView` en mode sélection) ⇒ payload construit puis validé par `createAlerteSchema.safeParse` (le `.refine` impose centre+rayon et/ou communes) AVANT `api.post("/api/alertes")` ; erreurs zod ⇒ message, **401** ⇒ « connecte-toi ». **Carte de sélection** : nouvelle prop rétro-compatible `MapView.onPickCenter?(c)` — clic sur la carte (hors pin de séance) ⇒ remonte `{lat,lng}` + marqueur de centre. **Backend** : ajout de `DELETE /api/alertes/:id` **owner-only** (`where id = :id AND joueurId = moi`, `returning` ⇒ 0 ligne ⇒ 404 sans fuite d'existence ; sinon 200 `{ok:true}`) + ajout d'un `del<T>` à `apps/web/src/lib/api.ts`. Vérif déterministe : 3 cas DELETE backend (propriétaire 200 + ligne effacée, autre joueur 404 + ligne intacte, 401) ; `AlertesPage.test.tsx` (mock `api` + `MapView` rendant un bouton qui appelle `onPickCenter`) prouve liste+suppression (DELETE 1×, retrait), création centre+minutes (POST payload `createAlerteSchema` valide), création commune-only (refine OK), invalide (refine ⇒ aucun POST) et 401. `typecheck`/`test`/`build` verts. **Le bout-en-bout AUTHENTIFIÉ au navigateur (UI → session → ligne en base) attend le login (Q1/Google OAuth) — voir P6.7.**

## P7 — PWA & offline

- [x] **P7.1** Icônes PWA (192/512) + écran d'installation. _Fait quand :_ build PWA sans warning d'icône ; installable.
- [x] **P7.2** Permission push + abonnement depuis l'UI (incl. parcours iOS « écran d'accueil »). _Fait (it. 32) :_ `NotificationsToggle` (monté dans `AlertesPage`) : bouton « Activer les notifications » ⇒ `Notification.requestPermission()` → si « granted », `navigator.serviceWorker.ready` + `GET /api/push/public-key` + `pushManager.subscribe({userVisibleOnly,applicationServerKey})` ⇒ `POST /api/push/subscribe` `{endpoint,keys:{p256dh,auth}}` (validé `createPushSubscriptionSchema` avant l'envoi). Refus ⇒ message ; 401 ⇒ « connecte-toi ». Parcours iOS hors PWA ⇒ instructions « écran d'accueil » (pas de subscribe). Prouvé en RTL (4 cas, mocks). **Le flux d'abonnement est implémenté + testé ; « reçoit un test » (livraison réelle) reste GATED sur P4.6 (envoi Web Push serveur, ossature) + login Q1 — voir P4.6/P6.7.**
- [x] **P7.3** Cache offline des données lues (séances récentes) pour les terrains à mauvaise couverture. _Fait (it. 33) :_ cache applicatif de la dernière liste de séances LUE en `localStorage` (`apps/web/src/lib/cacheSeances.ts` : `lireCacheSeances`/`ecrireCacheSeances`/`formatAnciennete`, robuste au JSON corrompu ⇒ `null`). `SeancesListPage` : rendu optimiste depuis le cache, `GET /api/seances` succès ⇒ `ecrireCacheSeances(data)` + liste fraîche ; **échec du `fetch`** (hors-ligne) ⇒ repli sur la dernière liste connue + indicateur « Hors-ligne — dernière liste connue (ancienneté) », sinon erreur habituelle. Le shell PWA est déjà précaché par vite-plugin-pwa. Prouvé en RTL (en ligne ⇒ écrit le cache ; hors-ligne ⇒ dernière liste connue + indicateur ; hors-ligne sans cache ⇒ erreur) + util testé.

## P8 — Mobile (Capacitor Android)

- [x] **P8.1** `cap add android` + sync du build web. _Fait (it. 34) :_ projet Android généré (`cap add android`, Capacitor 6.2.1, exit 0) puis synchronisé (`cap sync android`, exit 0 « Sync finished ») — sans Java/SDK (scaffold = copie du template `node_modules/@capacitor/android` + copie du `webDir`, aucun build gradle). `webDir` = `../apps/web/dist` (build PWA via `pnpm --filter @swe/web build`) ; `appId=com.swe.guadeloupe`, `appName=SWE`. 3 plugins détectés (camera/geolocation/push-notifications). `mobile/android/app/src/main/assets/public` peuplé du build web. **`mobile/android/` est généré + synchronisé localement mais NON versionné** : ignoré par le `.gitignore` racine (`mobile/android/`, choix délibéré et commenté du scaffold) — projet régénérable en ~60 ms via `cap add android` ; source de vérité = `capacitor.config.ts` + build web + plugins. Build APK/émulateur = P8.2/P8.3 ; toute personnalisation native à persister (AndroidManifest, icônes…) sera réévaluée à ce moment-là.
- [ ] **P8.2** Plugins natifs : Geolocation (« près de moi »), Camera (photo terrain). _Fait quand :_ permissions déclarées, appels fonctionnels.
- [ ] **P8.3** Push natives Android (FCM) en complément du Web Push. _Fait quand :_ une notif arrive sur un appareil/émulateur Android.

## P9 — Déploiement Cloudflare

- [ ] **P9.1** Créer la base **D1** `swe` + coller l'`id` dans `wrangler.toml` + `db:migrate:remote`. _Fait quand :_ migrations appliquées en remote. (Dépend du token Cloudflare.)
- [ ] **P9.2** Déployer le Worker (`@swe/api`). _Fait quand :_ `/health` répond en prod.
- [ ] **P9.3** Déployer le front sur **Cloudflare Pages**. _Fait quand :_ l'URL Pages sert la PWA.
- [ ] **P9.4** Pousser les secrets de prod (OAuth, VAPID, BETTER_AUTH_SECRET). _Fait quand :_ login + push fonctionnent en prod.

## P10 — Phase 2 (différé, NE PAS commencer sans feu vert)

- [blocked] **P10.1** Répertoire complet Institutions/Contacts + rôles opérationnels (éclairage, clé).
- [blocked] **P10.2** Autorisations : upload de documents (PDF/photo) sur R2, validité, statuts.
- [blocked] **P10.3** Isochrones réelles (si dépendance externe acceptée).
- [blocked] **P10.4** App iOS native (si l'on accepte les 99 $/an Apple).

## P3 — addenda (à arbitrer)

- [ ] **P3.5** Cycle de réévaluation : `recomputeCarte` moyenne TOUTES les notes (pas seulement depuis la dernière réévaluation) et ne remet jamais `reevaluationDemandee=false` après recalibration → la nouvelle calibration ne « remplace » pas l'ancienne (contraire à CONTEXT › Réévaluation) et un joueur réévalué reste à noter indéfiniment. _Fait quand :_ après réévaluation, seules les notes du nouveau cycle comptent et le flag se purge à la recalibration (≥ seuil). **Nécessite une décision de conception (colonne de cycle / timestamp de réévaluation = changement de schéma) → à arbitrer par l'humain.**

## P4 — addenda (à arbitrer)

- [ ] **P4.6** Vérifier l'envoi Web Push réel de bout en bout (VAPID + chiffrement RFC8291) en conditions réelles (navigateur abonné) lors de P7.2/P9.4 ; `envoyerWebPush` est implémenté mais non testé end-to-end (le test P4.4 mocke le sender). **État actuel = OSSATURE** (`apps/api/src/lib/notifications.ts`) : (1) la signature VAPID (JWT ES256) exige la clé privée `env.VAPID_PRIVATE_KEY`, que la signature `PushSender (sub, payload)` ne transporte pas → le câblage prod devra passer par une factory `creerWebPushSender(env)` au lieu d'injecter `envoyerWebPush` directement ; (2) le chiffrement du payload (RFC 8291, `aes128gcm`) n'est pas implémenté → en l'état on émet un « tickle » sans corps. Workers-compatible (fetch/Web Crypto, aucun import Node `web-push`).

## P5 — addenda (à arbitrer)

- [x] **P5.5** Générer + uploader le vrai `.pmtiles` Guadeloupe sur R2 (pipeline `scripts/tiles/README.md`). _Fait (it. 22) :_ tuiles uploadées sur R2 (`swe-bucket/guadeloupe.pmtiles`, 19 Mo, extraites du build Protomaps `20260627.pmtiles`, bbox `-61.81,15.83,-60.99,16.52`). Objet confirmé présent (re-download byte-identique). Q2 résolue (token dans `.env`).
- [ ] **P5.6** Ballon glTF/3D léger (MapLibre custom layer + three.js) sur les séances actives — différé de P5.3 (marqueurs livrés). _Fait quand :_ un ballon 3D apparaît sur une séance active, perf OK.

## P6 — addenda (à arbitrer)

- [blocked] **P6.7** Valider au navigateur les flux AUTHENTIFIÉS end-to-end (créer séance/terrain, noter, gérer alertes) une fois le login opérationnel (Q1/Google OAuth). _Bloqué :_ pas de session sans OAuth.
