# ROADMAP — Actividom

> Vue **stratégique** et tournée vers l'avenir. Le détail tâche-par-tâche vit dans
> `docs/loop/BACKLOG.md` ; les décisions d'archi dans `docs/adr/` ; les arbitrages
> d'implémentation dans `docs/loop/DECISIONS.md` ; ce qui attend une réponse humaine
> dans `docs/loop/OPEN-QUESTIONS.md`. Ce fichier ne les duplique pas : il situe les
> **jalons** et leurs dépendances.
>
> Dernière mise à jour : 2026-06-29.

## Où on en est

L'app **publique est en ligne et fonctionnelle**, **154 tests verts**.

| Domaine | État |
|---|---|
| Front (Cloudflare Pages) | ✅ `https://swe-web-ctf.pages.dev` |
| API (Worker) | ✅ `https://swe-api.services-665.workers.dev` |
| Base D1 + tuiles R2 (Guadeloupe) | ✅ migrée, carte rend |
| Cœur métier (séances, inscription, notation, calibration, alertes) | ✅ P0–P6 |
| Web Push (chiffrement RFC 8291 vérifié par vecteur) | ✅ P4.x / P4.6 |
| PWA & offline | ✅ P7 |
| Mobile Capacitor Android (`mobile/android/` versionné, `targetSdk 35`) | ✅ P8.1/P8.2/P8.4 |
| Déploiement Cloudflare | ✅ P9.1–P9.3 (P9.4 partiel) |
| Design « Lagon & Gazon » (responsive desktop/tablette) | ✅ P11 |

**Légende jalons :** 🔴 bloqué (attend l'humain/un externe) · 🟡 différé (décidé, pas urgent) · 🟢 prêt à faire.

---

## Jalons

### M1 — Activer le login : Google OAuth + Email OTP 🔴
**Objectif :** deux voies de connexion — **Google** (social) et **e-mail sans mot de passe (OTP, code à 6 chiffres)**.
**Débloque :** P1.4 (UI connexion), **P6.7** (flux authentifiés end-to-end au navigateur), et le « login » de **P9.4** (prod).

**Google OAuth (toi seul) :** créer un client OAuth « Web » dans Google Cloud Console (gratuit) et déposer `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` dans `.env` (racine) + `apps/api/.dev.vars`. Redirect URIs : `http://localhost:8787/api/auth/callback/google` (dev) **et** `https://swe-api.services-665.workers.dev/api/auth/callback/google` (prod). Le câblage Better Auth existe déjà (`auth.ts`, activé dès que les clés sont là).

**Email OTP (à implémenter + un compte fournisseur) :** plugin Better Auth **`emailOTP`** → on implémente `sendVerificationOTP()` qui appelle l'**API HTTP d'un fournisseur** (un Worker ne fait pas de SMTP). Choix : **Resend** (tier gratuit 100 e-mails/jour). Le code OTP est généré / vérifié / expiré par Better Auth ; la clé API Resend en **secret Worker**. Décision actée : **code à 6 chiffres** (pas de magic link — se saisit dans tout navigateur, Samsung Internet inclus).

**Pré-requis deliverability :** un **domaine perso** (cf. M1-bis) pour SPF/DKIM, sinon les OTP risquent le spam (`*.pages.dev`/`*.workers.dev` ne permettent pas ces DNS).

**À ne pas oublier :** séparer `APP_URL` en deux vars (CORS Pages vs `baseURL` Better Auth) — détaillé dans `DECISIONS.md`.
_Réf. : OPEN-QUESTIONS Q1._

### M1-bis — Domaine perso (envoi e-mail + marque) 🟢
**Pourquoi :** débloque proprement l'Email OTP (SPF/DKIM = deliverability) **et** donne un vrai nom de marque. Aujourd'hui l'app vit sur les sous-domaines Cloudflare (`*.pages.dev`/`*.workers.dev`), où l'on ne peut pas poser les DNS e-mail.
**Coût :** **~10 €/an** — petit coût récurrent **assumé** (léger écart au « sans jamais payer » de l'ADR 0002, à acter/amender).
**Étapes :** choisir + acheter un domaine (ex. `.gp` / `.fr` / `.app`) → DNS sur Cloudflare → l'utiliser pour Pages/Worker (domaines personnalisés) **et** comme expéditeur Resend (SPF/DKIM/DMARC).
**Décision :** ⏳ nom de domaine à choisir.

### M2 — Notifications de bout en bout 🔴/🟢
- **Web Push (PWA)** : code d'envoi **fait et déployé** (P4.6), abonnement UI fait (P7.2). Reste un **check manuel** : un vrai navigateur abonné reçoit bien une notif (la livraison réelle dépend aussi du login prod → M1). 🟢 dès M1.
- **Push natives Android (FCM)** : 🔴 manque le **`google-services.json`** d'un projet Firebase (toi seul). Le Web Push reste le canal principal cross-plateforme ; FCM est un complément Android natif. _Réf. : OPEN-QUESTIONS Q3, P8.3._

### M3 — Distribution Play Store (supprimer le warning Play Protect) 🟡
**Pourquoi :** le warning « Unsafe app blocked » vient du **WebAPK minté par Samsung Internet** (réputation Play Protect), pas de notre app. Publié au Store en **TWA**, il n'y a plus de WebAPK → **plus de warning (Samsung ET Chrome)** + barre d'URL masquée. _Réf. : ADR 0003._
**Décision actuelle : différé** — impact quasi nul (quirk Samsung Internet ; « Installer quand même » ou Chrome suffisent gratuitement).
**Coût :** **25 $ une fois** (Play Console, par compte développeur — apps illimitées ; déjà acté par l'ADR 0002). Tout le reste est gratuit (Bubblewrap, GitHub Actions, hébergement Pages).
**Étapes le jour J :**
1. Générer un **keystore** de signature (à archiver précieusement).
2. Servir un **vrai `/.well-known/assetlinks.json`** sur Pages (aujourd'hui absent — le 200 est un fallback SPA) avec l'empreinte **SHA-256** du keystore.
3. **Bubblewrap** : générer la TWA → **AAB signé** (`targetSdk 35`).
4. **CI GitHub Actions** : workflow build + signature (keystore en secret chiffré ; l'env de boucle n'a pas le SDK Android).
5. **Play Console** : uploader l'AAB + fiche Store.
*(Alternative à l'étape 3 : un AAB **Capacitor** depuis `mobile/android/` déjà scaffafold — même résultat, wrapper plus lourd.)*
**Validation préalable suggérée :** reproduire l'install via **Chrome** sur l'appareil Samsung pour confirmer que le warning est bien propre à Samsung Internet.

### M4 — Phase 2 (P10) 🟡
Différé, **ne pas commencer sans feu vert**. _Réf. : BACKLOG P10._
- Répertoire Institutions/Contacts + rôles opérationnels (P10.1).
- Upload de documents (PDF/photo) sur R2 + statuts (P10.2).
- Isochrones réelles si dépendance externe acceptée (P10.3).
- **App iOS native** (P10.4) — **exclue tant qu'on refuse les 99 $/an Apple** (ADR 0002) ; iOS reste servi par la PWA.

---

## Dépendances humaines (récap)

| Jalon | Bloqueur | Qui le lève |
|---|---|---|
| M1 (login Google) | Clés Google OAuth | toi (Google Cloud Console, gratuit) |
| M1 (login e-mail OTP) | Compte Resend (gratuit) + clé API | toi (compte) ; je code le plugin `emailOTP` + l'envoi |
| M1-bis (domaine) | Achat domaine ~10 €/an + choix du nom | toi (achat) ; je branche DNS/SPF/DKIM |
| M2 (FCM) | `google-services.json` (Firebase) | toi (console Firebase, gratuit) |
| M3 (Store) | Compte Play Console 25 $ + keystore + upload | toi (paiement + console) ; je prépare assetlinks/Bubblewrap/CI |
| M4 (iOS natif) | Acceptation des 99 $/an Apple | toi (décision business) |

## Contraintes directrices (rappel)

- **« Gratuit (ou presque) à vie »** : coûts acceptés = **25 $ une fois** (Play Store, optionnel) + **~10 €/an** (domaine perso, pour l'Email OTP & la marque — léger écart au « sans jamais payer » de l'ADR 0002, **assumé**). App Store iOS (99 $/an) **exclu**. _ADR 0002 — à amender pour le domaine._
- **PWA d'abord**, enrobée Android via Capacitor/TWA ; iOS = PWA. _ADR 0002._
- **TypeScript + Workers + D1** partout. _ADR 0001._
- Langue UI & commentaires : **français**. _DECISIONS.md._
- Déploiement Worker prod **uniquement** via `pnpm --filter @actividom/api deploy:prod` (sinon `APP_URL` repasse à localhost → CORS cassé). _DECISIONS.md._
