# Distribution Android & warning Play Protect (WebAPK)

## Statut

accepté (court terme) — voie Store différée

## Contexte

Sur **Samsung Internet** (navigateur par défaut de l'appareil **Samsung** de
l'humain), presser « Installer » depuis `https://swe-web-ctf.pages.dev` (aucune
app native installée) déclenche un blocage **Google Play Protect** :

> *Unsafe app blocked — Actividom — This app was built for an older version of Android
> and doesn't include the latest privacy protections.*

> ⚠️ **Correction de diagnostic** : le handoff de session supposait *Chrome
> Android*. La reproduction réelle a eu lieu sur **Samsung Internet** — ce qui
> change la cause probable (voir ci-dessous).

Diagnostic (affiné après confirmation du navigateur) :

- Installer une PWA sur Android fait **minter un WebAPK** (fin wrapper natif du
  site). Deux serveurs de minting existent : celui de **Chrome/Google** (sur
  appareils avec Google Mobile Services) et celui de **Samsung Internet** — **seul
  autre navigateur à minter ses propres WebAPK, et uniquement sur appareil
  Samsung**. Ici, le WebAPK a donc été minté par **Samsung**, pas par Chrome.
- **Play Protect ne fait pas toujours confiance aux WebAPK mintés par Samsung
  Internet** et affiche ce warning **sans que la PWA ait quoi que ce soit
  d'anormal** — critère vraisemblablement lié à la **réputation** du domaine (les
  PWA connues type X/Uber ne sont pas flaggées). Ce n'est donc **pas (seulement)
  une question de `targetSdk`** : c'est un comportement **spécifique au couple
  Samsung Internet + Play Protect**.
- L'utilisateur peut presser **« Installer quand même »** dans le dialogue : la
  PWA s'installe et fonctionne normalement.
- Le `targetSdkVersion` d'un WebAPK est fixé par le **serveur de minting**, **pas**
  par notre `manifest.webmanifest` → nos changements de manifest ne corrigent pas
  ce point.
- Le correctif natif `targetSdkVersion = 35` (commit `136bf96`, `mobile/android/`)
  concerne le **chemin Capacitor (APK/AAB)**, **pas** le WebAPK. Ne pas confondre.

Triage effectué (it. de cette session) :

| Vérif | Résultat |
|---|---|
| Manifest prod servi | ✅ 200 `application/manifest+json`, complet (name/scope/start_url/display/icônes 192/512/maskable) |
| Champ `id` | ⚠️ était absent → **ajouté** (`id: "/"`, stabilité de l'identité WebAPK) |
| `share_target` POST (bloqueur d'install Samsung connu) | ✅ **absent** de notre manifest |
| `/.well-known/assetlinks.json` | ❌ **inexistant** (le 200 observé = fallback SPA `index.html`) — requis pour une TWA |
| Navigateur / portée | **Samsung Internet sur appareil Samsung** (pas Chrome) ; testé sur ce seul appareil → comportement Samsung-minting + Play Protect, impact quasi nul sur les utilisateurs Chrome |

## Décision

**Court terme : accepter le warning.** La PWA fonctionne **parfaitement en
navigateur** ; même sur Samsung Internet, « Installer quand même » débloque
l'install, et l'app reste utilisable via raccourci / favori. On ne publie pas au
Store maintenant.

Deux actions de polissage seulement :

1. **Manifest** : ajout d'un `id` stable (`id: "/"`) — découple l'identité de la
   PWA de `start_url` (évite un re-minting de WebAPK si `start_url` change). **Ne
   supprime pas** le warning.
2. **Documentation** : la présente ADR + MAJ de `OPEN-QUESTIONS.md` (Q3).

**Voie de correction définitive (différée) :** publier la PWA au **Play Store**
en **TWA via Bubblewrap** (AAB signé, `targetSdk 35`). Installée depuis le Store,
il n'y a **plus de WebAPK minté → plus de warning** (ni Samsung ni Chrome), et la
barre d'URL disparaît (Digital Asset Links). Une présence au Store améliore aussi
la **réputation** Play Protect. Build via **CI GitHub Actions** (l'environnement
de boucle n'a pas le SDK Android ; keystore en secret CI). Pré-requis identifiés :

- compte **Play Console** (25 $ une fois, déjà acté par l'ADR 0002) ;
- **keystore** de signature (empreinte SHA-256) ;
- un **vrai `/.well-known/assetlinks.json`** servi par le domaine Pages
  (aujourd'hui absent — le 200 est un fallback SPA) ;
- workflow CI build + signature de l'AAB.

## Pourquoi

- Le warning provient du **minting WebAPK de Samsung Internet** (navigateur + OEM
  spécifiques), pas d'un blocage universel côté Chrome ⇒ impact sur la majorité
  des utilisateurs (Chrome) quasi nul, et **« Installer quand même »** débloque
  l'install ⇒ ne justifie pas (encore) l'investissement Store + l'effort
  CI/keystore/assetlinks.
- Le warning porte sur un artefact **hors de notre contrôle** (WebAPK minté + score
  de réputation Play Protect) : aucun changement de notre manifest ne le corrige
  de façon fiable.
- L'app **PUBLIQUE est en ligne et fonctionnelle** (carte, lectures cross-origin) ;
  la valeur utilisateur est déjà livrée via le navigateur.
- Cohérent avec l'ADR 0002 « PWA d'abord » : le Store reste **optionnel** et
  activable sans réécriture le jour voulu.

## Conséquences

- Sur **Samsung Internet**, l'install via WebAPK Samsung peut afficher le warning ;
  **contournements** (PWA pleinement fonctionnelle dans tous les cas, push Web
  incluses cf. ADR 0002) : (a) presser **« Installer quand même »** ; (b) installer
  plutôt via **Chrome** (minting Google, comportement différent) ; (c) ajouter en
  simple raccourci écran d'accueil.
- Quand la voie Store sera activée (TWA + CI) : générer le keystore, servir un
  vrai `assetlinks.json` avec l'empreinte SHA-256, et publier l'AAB. À rouvrir
  via `OPEN-QUESTIONS.md` Q3.
- Le `targetSdk 35` natif (`mobile/android/`, commit `136bf96`) reste pertinent
  pour le **chemin Capacitor AAB** — alternative à la TWA, même résultat Store.
- À confirmer si besoin : reproduire l'install via **Chrome** sur le même appareil
  pour valider que le warning est bien **propre à Samsung Internet** (hypothèse la
  plus probable au vu du minting Samsung).
