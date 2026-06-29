# Actividom — Système de design « Lagon & Gazon »

Source de vérité du design de la PWA Actividom (foot informel en Guadeloupe). Mobile-first,
app-native, chaleureux et sportif. Tout ce qui suit est implémenté dans
`apps/web/src/styles.css` (tokens `:root`) et appliqué par les composants.

> Thèse : **foot du soir antillais**. Des surfaces claires et énergiques pour
> parcourir & organiser, lisibles et map-friendly — et **la carte joueur façon FIFA
> comme joyau sombre & lumineux**, le seul élément volontairement audacieux. Tout le
> reste reste calme et discipliné autour d'elle.

À éviter (défauts « IA générique ») : crème + serif + terracotta ; near-black + un
seul accent acid ; broadsheet à filets et colonnes. Nous sommes colorés, antillais.

---

## 1. Couleur

| Token | Hex | Usage |
| --- | --- | --- |
| `--gazon` | `#12A150` | Vert gazon — couleur de marque, actions primaires |
| `--gazon-deep` | `#0B7A3B` | Vert profond — texte/bordures sur fond clair, états pressés |
| `--gazon-clair` | `#3FBF73` | Vert clair — dégradés, surbrillances |
| `--lagon` | `#0FB5C9` | Turquoise Caraïbe — secondaire, liens, carte, frais |
| `--lagon-deep` | `#0A8E9E` | Turquoise profond — texte de liens AA sur clair |
| `--mangue` | `#FF7A3C` | Mangue / coucher de soleil — énergie, CTA secondaires, « actif » |
| `--hibiscus` | `#FF3D8B` | Rose vif — alertes/notifications, **à très petite dose** |
| `--soleil` | `#FFC247` | Or projecteur — calibration, étoiles, surbrillances de la carte |
| `--encre` | `#0A201A` | Texte principal (vert-pin presque noir) |
| `--encre-doux` | `#4A5E57` | Texte secondaire, légendes |
| `--sable` | `#F5F7F2` | Fond clair (blanc-menthe chaud, **pas crème**) |
| `--blanc` | `#FFFFFF` | Cards, surfaces |
| `--nuit-1 → --nuit-2` | `#08171A → #0E2A2E` | Dégradé de la carte FIFA + surfaces « soir » |
| `--ligne` | `#E6EAE3` | Bordures douces |

Contraste : viser **AA**. Le corps de texte est en `--encre`/`--encre-doux` sur
clair ; les couleurs vives servent les aplats, CTA et icônes — jamais le corps de
texte long. Les liens utilisent `--lagon-deep` (AA sur `--sable`).

Ombres douces et légèrement teintées (jamais du noir pur) : `--ombre-s/m/l`, plus
`--ombre-gazon` (halo vert pour le CTA flottant).

## 2. Typographie

- **Display** : `Archivo` (700/800/900) — énergie maillot/stade. Noms de séances,
  titres, et surtout le **grand OVR** de la carte. Numérique en `tabular-nums`.
- **Corps / UI** : `Hanken Grotesk` (400/500/600/700) — chaleureuse et lisible
  (on évite « Inter partout »).
- Self-hosted via `@fontsource/*` (sous-ensembles latins) → 100 % offline/PWA.

Échelle (tokens `--tx-*`) :

| Rôle | Taille | Police / poids |
| --- | --- | --- |
| Display (OVR, hero) | `clamp(2rem, 6vw, 2.6rem)` | Archivo 900 |
| H1 page | `clamp(1.5rem, 4.5vw, 1.9rem)` | Archivo 800 |
| H2 section | `1.2rem` | Archivo 700 |
| Corps | `1rem` (16px) | Hanken 400/500 |
| Petit / légende | `0.8125rem` | Hanken 500 |
| Sur-titre (chips, tags) | `0.72rem` maj. `+.04em` | Hanken 700 |

## 3. Espacement, rayons, surfaces

- Échelle d'espacement 4px : `--esp-1 .25rem … --esp-7 3rem`. Généreux, jamais tassé.
- Rayons : `--r-xs 8 / --r-s 12 / --r-m 16 / --r-l 20 / --r-xl 28 / --r-pill 999`.
  Cards en `--r-l` (20px), pills en `--r-pill`.
- Surfaces : fond `--sable`, cards `--blanc` avec `--ombre-m`. Conteneur centré
  `max-width: 720px` ; responsive **jusqu'à 360px** sans débordement.

## 4. Layout app-native

- **Barre d'onglets EN BAS** (`.tabbar`, `position: fixed`) : **Séances · Carte ·
  Créer (FAB central proéminent) · Profil · Alertes**. Icônes SVG inline + labels
  courts. Cibles tactiles ≥ 44px. `env(safe-area-inset-bottom)` respecté.
  - Le **FAB Créer** (vert, surélevé, halo `--ombre-gazon`) ouvre un petit menu :
    « Créer une séance » / « Créer un terrain ».
  - « Séances » et « Carte » partagent la page `/` (carte en tête + liste) ;
    « Carte » cible l'ancre `#carte` (focus sur la carte).
- **Top bar** mince (`.appbar`, sticky, translucide) : wordmark `⚽ Actividom` — identité
  discrète, les titres de page sont portés par les `<h1>`.
- **Liste séances** : carte en tête + **cards** scrollables (nom du terrain en
  display, chips éclairage/distance, **jauge en pilule** colorée, date tabulaire).

## 5. Composants (classes réutilisables)

- **Boutons** : `.bouton` (primaire gazon), `.bouton-secondaire` (contour lagon),
  `.lien-action` (ghost souligné). Pression : `scale(.97)` subtil.
- **Champs** : `input/select/textarea` dans `.champ` — fond blanc, bordure `--ligne`,
  focus visible (anneau `--lagon`). `.formulaire` en grille espacée.
- **Cards** : `.seance`, `.alerte`, `.notifs`, `.block` — `--blanc`, `--r-l`,
  `--ombre-m`, padding généreux, lift au survol.
- **Chips** : `.seance__tag` (éclairage, teinte lagon), `.seance__dist` (distance,
  pastille). **Jauge en pilule** : `.seance__jauge` (teinte gazon, gras tabulaire).
- **Badge** : `.player-card__badge` (EN CALIBRATION, or `--soleil`).
- **États** : `.hint` (neutre), `.vide` (état vide invitant, carte pointillée),
  `.erreur` (rouge doux), `.hors-ligne` (ambré), `.succes` (gazon). Voix FR
  invitante (« Aucune séance près de toi — organise la première ⚽ »).

## 6. Élément signature — la carte joueur (`PlayerCard`)

La **seule audace**. Dégradé `--nuit`, glow, **parallaxe au pointeur** (transform
CSS, aucune dépendance 3D), grand **OVR** en Archivo 900 tabulaire, **5 axes** en
grille lisible, **Fair-play séparé** (il n'entre pas dans la note globale, cf.
CONTEXT). Deux états :

- **Calibrée** (`.player-card--calibree`) : liseré et halo **or** `--soleil`,
  voile holographique — la carte « se fige », mémorable.
- **En calibration** (`.player-card--calibration`) : accent plus frais (`--lagon`),
  **badge « EN CALIBRATION »** or soigné.

## 7. Motion

Sobre, et **`prefers-reduced-motion` respecté** (tilt et transitions neutralisés).
Durées `--dur-1 120ms / --dur-2 200ms / --dur-3 320ms`, easing `--ease`.

- Carte : tilt + sweep de brillance au survol.
- Liste : apparition décalée (stagger) douce.
- Boutons : press/scale. FAB & onglet actif : transition de couleur.
- Pas d'animation gratuite (sinon « ça sent l'IA »).

## 8. Voix (FR, active, sportive, claire)

États vides = **invitations** ; erreurs = **claires + actionnables** ; boutons =
**action exacte** (« Créer la séance », « M'inscrire », « Activer les notifications »).
Vocabulaire figé par `CONTEXT.md` : Séance, Terrain, Carte, Fair-play, Alerte, Jauge,
Calibration, Réévaluation.

## 9. Accessibilité (non négociable)

Focus clavier visible (anneau `--lagon`), contraste AA, `aria` corrects, cibles
tactiles ≥ 44px, libellés de navigation stables (préservent le contrat des tests RTL).
