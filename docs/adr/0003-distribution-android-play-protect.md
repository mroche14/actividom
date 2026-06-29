# Distribution Android & warning Play Protect (WebAPK)

## Statut

accepté (court terme) — voie Store différée

## Contexte

Sur **Chrome Android**, presser « Installer » depuis `https://swe-web-ctf.pages.dev`
(aucune app native installée) déclenche un blocage **Google Play Protect** :

> *Unsafe app blocked — SWE — This app was built for an older version of Android
> and doesn't include the latest privacy protections.*

Diagnostic (cf. handoff de session) :

- Installer une PWA sur Android fait **minter un WebAPK** par Chrome (via le
  *WebAPK Minting Server* de Google). C'est **ce WebAPK** que Play Protect bloque,
  **pas** l'app Capacitor.
- Le `targetSdkVersion` d'un WebAPK est fixé par **Google/Chrome**, **pas** par
  notre `manifest.webmanifest` → nos changements de manifest ne corrigent pas ce
  point. C'est une **classe de problème côté Google** observée sur certains
  appareils/versions de Chrome (2024-2025).
- Le correctif natif `targetSdkVersion = 35` (commit `136bf96`, `mobile/android/`)
  concerne le **chemin Capacitor (APK/AAB)**, **pas** le WebAPK. Ne pas confondre.

Triage effectué (it. de cette session) :

| Vérif | Résultat |
|---|---|
| Manifest prod servi | ✅ 200 `application/manifest+json`, complet (name/scope/start_url/display/icônes 192/512/maskable) |
| Champ `id` | ⚠️ était absent → **ajouté** (`id: "/"`, stabilité de l'identité WebAPK) |
| `/.well-known/assetlinks.json` | ❌ **inexistant** (le 200 observé = fallback SPA `index.html`) — requis pour une TWA |
| Portée du warning | testé **uniquement sur l'appareil de l'humain** → possiblement spécifique à un shell WebAPK obsolète, impact utilisateur potentiellement faible |

## Décision

**Court terme : accepter le warning.** La PWA fonctionne **parfaitement en
navigateur** ; elle reste utilisable via raccourci / favori sans déclencher de
warning. On ne publie pas au Store maintenant.

Deux actions de polissage seulement :

1. **Manifest** : ajout d'un `id` stable (`id: "/"`) — découple l'identité de la
   PWA de `start_url` (évite un re-minting de WebAPK si `start_url` change). **Ne
   supprime pas** le warning.
2. **Documentation** : la présente ADR + MAJ de `OPEN-QUESTIONS.md` (Q3).

**Voie de correction définitive (différée) :** publier la PWA au **Play Store**
en **TWA via Bubblewrap** (AAB signé, `targetSdk 35`). Installée depuis le Store,
il n'y a **plus de WebAPK minté → plus de warning**, et la barre d'URL disparaît
(Digital Asset Links). Build via **CI GitHub Actions** (l'environnement de boucle
n'a pas le SDK Android ; keystore en secret CI). Pré-requis identifiés :

- compte **Play Console** (25 $ une fois, déjà acté par l'ADR 0002) ;
- **keystore** de signature (empreinte SHA-256) ;
- un **vrai `/.well-known/assetlinks.json`** servi par le domaine Pages
  (aujourd'hui absent — le 200 est un fallback SPA) ;
- workflow CI build + signature de l'AAB.

## Pourquoi

- Le warning porte sur un artefact **contrôlé par Google** (targetSdk du WebAPK) :
  aucun changement de notre manifest ne le corrige de façon fiable.
- La portée n'est confirmée que sur **un seul appareil** ⇒ peut être un shell
  WebAPK obsolète local plutôt qu'un blocage universel ⇒ ne justifie pas (encore)
  l'investissement Store + l'effort CI/keystore/assetlinks.
- L'app **PUBLIQUE est en ligne et fonctionnelle** (carte, lectures cross-origin) ;
  la valeur utilisateur est déjà livrée via le navigateur.
- Cohérent avec l'ADR 0002 « PWA d'abord » : le Store reste **optionnel** et
  activable sans réécriture le jour voulu.

## Conséquences

- Sur les appareils concernés, l'install « plein écran » via WebAPK affiche le
  warning ; **contournement** : ajouter le site à l'écran d'accueil via le menu
  Chrome (raccourci) ou l'utiliser en favori — pas de warning, PWA pleinement
  fonctionnelle (push Web incluses, cf. ADR 0002).
- Quand la voie Store sera activée (TWA + CI) : générer le keystore, servir un
  vrai `assetlinks.json` avec l'empreinte SHA-256, et publier l'AAB. À rouvrir
  via `OPEN-QUESTIONS.md` Q3.
- Le `targetSdk 35` natif (`mobile/android/`, commit `136bf96`) reste pertinent
  pour le **chemin Capacitor AAB** — alternative à la TWA, même résultat Store.
