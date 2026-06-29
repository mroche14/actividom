# Actividom — Séances de foot en Guadeloupe

**Actividom** — application (web + mobile) pour découvrir, organiser et rejoindre des séances de football informelles entre amis (un « swe » en créole) en Guadeloupe, et pour gérer les terrains et les autorisations qui permettent d'y jouer.

## Language

**SWE**:
Terme créole désignant une séance de football informelle entre amis (par opposition à un match officiel). C'est le mot culturel/parlé. Dans le modèle de données, on l'appelle **Séance**.
_Avoid_: match (réservé à un contexte officiel), partie

**Séance**:
Un évènement de football daté (date, horaire) qui se déroule sur un Terrain et auquel des joueurs s'inscrivent. Nom canonique du SWE dans le code et les données.
_Avoid_: SWE (dans le code), évènement, session (anglais)

**Terrain**:
Le lieu physique, durable et réutilisable, où se déroulent les séances. Porte sa localisation, son caractère payant ou gratuit, et les autorisations/contacts qui en permettent l'usage. Une même séance n'existe que sur un seul terrain ; un terrain accueille plusieurs séances dans le temps. Un terrain peut exister et accueillir des séances sans autorisation enregistrée : l'autorisation est une métadonnée optionnelle, jamais un prérequis.
_Avoid_: stade, lieu, spot, endroit

**Joueur**:
Une personne qui participe aux séances. Acteur principal de l'application.
_Avoid_: utilisateur (dans le langage métier), membre

**Organisateur**:
Le joueur qui a créé une séance et en est responsable. C'est un rôle porté par une séance (par contexte), pas un statut global de l'application : tout joueur devient organisateur des séances qu'il crée.
_Avoid_: créateur, admin, capitaine

**Inscription**:
Le rattachement d'un joueur à une séance pour y participer. Exige un compte. Jamais refusée (pas de blocage à la capacité).
_Avoid_: réservation, ticket

**Jauge**:
L'indicateur du remplissage d'une séance par rapport au nombre idéal de joueurs fixé par l'organisateur (ex. « 8 / 10 »). Purement indicative : elle informe mais ne bloque jamais une inscription.
_Avoid_: capacité, quota, limite

**Alerte**:
Un abonnement enregistré par un joueur pour être prévenu (push) quand une séance apparaît dans une zone qui l'intéresse. La zone se définit par un **rayon** autour d'un point (exprimé en minutes de trajet — converti en distance à vol d'oiseau via une vitesse moyenne — ou directement en km) et/ou par une liste de **communes**. Un joueur peut avoir plusieurs alertes (ex. « près de chez moi » et « près du boulot »).
_Avoid_: abonnement, suivi, watch

**Rayon de trajet**:
La distance à vol d'oiseau servant de proxy gratuit au « temps de trajet en voiture » d'une alerte. Calculé en distance haversine à partir d'une vitesse moyenne paramétrable. Ce n'est PAS une vraie isochrone routière (qui exigerait une infra payante) : il surestime l'accessibilité quand la route fait un détour (relief, traversée).
_Avoid_: isochrone, distance routière

## Notation

**Notation**:
Action par laquelle les joueurs présents à une séance évaluent un autre joueur encore « à calibrer », sur 5 axes de jeu (Vitesse, Technique, Passe, Défense, Physique) plus une note de Fair-play. Un joueur ne se note pas lui-même et ne peut noter que des présents à la même séance. Le niveau ne vient JAMAIS du résultat des matchs (ce n'est pas un ELO de match).
_Avoid_: vote, évaluation match, ELO de match

**Carte**:
Le profil visuel d'un joueur, façon carte FIFA, affichant sa Note globale et ses 5 axes. C'est la représentation gamifiée du niveau d'un joueur.
_Avoid_: fiche, profil (dans le contexte du niveau)

**Note globale**:
Le chiffre phare de la carte (style « 78 »), agrégat (moyenne pondérée) des 5 axes de jeu. Le Fair-play n'entre PAS dans la note globale ; il est affiché à part.
_Avoid_: ELO, score, rating

**Calibration**:
Le statut de la carte d'un joueur. « En calibration » tant que la carte a reçu moins de ~3 notes de pairs (note provisoire visible, joueur encore proposé à la notation). « Calibrée » au-delà du seuil : la carte se fige et le joueur n'est plus proposé à la notation — c'est ce qui évite de lasser les gens. La plupart des séances ne demandent de noter personne, seulement les joueurs présents encore en calibration.
_Avoid_: validation, vérification

**Réévaluation**:
Demande émise par un joueur pour être réévalué (parce qu'il a progressé ou que sa carte ne lui correspond pas). Elle remet son statut « à calibrer » : aux séances suivantes, ses présents le notent à nouveau jusqu'à recalibration. La nouvelle calibration remplace l'ancienne note globale ; l'historique reste visible sur le profil.
_Avoid_: reset, recalcul

**Fair-play**:
Note sociale/comportementale d'un joueur, donnée par les pairs, distincte et indépendante de la Note globale. Capture le côté « bon esprit » plutôt que le niveau technique.
_Avoid_: réputation, karma

## Terrains & autorisations

> Sous-domaine administratif, top-down et curatif (par opposition au cœur grand public). En MVP, réduit à des champs optionnels sur le Terrain ; le répertoire complet et le stockage de documents viennent en phase 2.

**Autorisation**:
Ce qui permet d'utiliser un terrain pour une séance, dans ses deux dimensions : **administrative** (le droit d'usage, accordé par une Institution ou un gérant) ET **opérationnelle** (faire allumer l'éclairage le soir, ouvrir/déverrouiller, fournir une clé). Comme « SWE » désigne souvent un foot du soir, la dimension opérationnelle est de premier plan : sans quelqu'un pour la lumière, pas de séance. En MVP : un simple statut + notes sur le terrain. En phase 2 : document stocké (PDF/photo), dates de validité, statut (demandée / accordée / refusée / expirée).
_Avoid_: permis, licence

**Institution**:
L'entité qui détient ou gère un terrain et en autorise l'usage — typiquement une mairie/commune, mais aussi un gérant privé ou une association. Distincte du Contact, qui est la personne.
_Avoid_: mairie (cas particulier), organisme

**Contact**:
Une personne référente rattachée à une institution ou à un terrain (nom, rôle, téléphone), à qui on s'adresse pour demander l'usage **et/ou pour les besoins opérationnels** d'une séance (faire allumer l'éclairage, ouvrir, apporter la clé). Le Contact est une personne ; l'Institution est l'entité.
_Avoid_: référent, responsable

**Nature d'accès** (du terrain):
Caractérise comment on accède au terrain : `libre` (ouvert à tous, sans formalité), `sur accord` (autorisation nécessaire) ou `payant` (location). Distinct du statut de l'autorisation.
_Avoid_: type, catégorie

**Éclairage**:
La capacité d'un terrain à être éclairé le soir, et la façon dont on l'active. Un terrain peut être `sans éclairage`, `éclairage libre` (interrupteur accessible) ou `éclairage sur demande` (il faut un Contact pour l'allumer). Déterminant pour les séances du soir.
_Avoid_: lumière, lampadaires
