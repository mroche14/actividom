# Stratégie « PWA d'abord », pérenne et gratuite à vie

## Statut

accepté

## Contexte

Contrainte dure du projet : héberger et distribuer l'app gratuitement, pour toujours, sans jamais payer. Cibles souhaitées : web + mobile (Capacitor).

Réalités de distribution :
- **PWA** (web installable) : 0 €, fonctionne sur Android, iOS et desktop.
- **Web Push** : gratuit via VAPID. Depuis iOS 16.4, fonctionne aussi sur iOS pour une PWA **ajoutée à l'écran d'accueil**, sans Apple Developer Program.
- **Google Play** (Android natif) : 25 $ une seule fois.
- **App Store** (iOS natif) : 99 $/an, à perpétuité — seul maillon qui contredit « gratuit à vie ».

## Décision

L'app est une **PWA d'abord**, enrobée en **app Android native via Capacitor** pour la présence Google Play et un accès natif fluide (géolocalisation, caméra). **Pas d'app iOS native** : sur iOS, on s'appuie sur la PWA (installable, push Web gratuites). L'app iOS native n'est ajoutée que le jour où l'on accepte la taxe Apple — sans réécriture, Capacitor le permet.

## Pourquoi

- Couvre iOS + Android + desktop, **push incluses partout, gratuitement**.
- Respecte « sans jamais payer » : seul coût ponctuel possible = 25 $ Google Play (optionnel).
- Une seule base de code (React/PWA) ; Capacitor n'est qu'un enrobage.

## Conséquences

- Sur iOS, l'installation est manuelle (« Sur l'écran d'accueil ») et les push exigent cette installation — friction assumée.
- Pas de fonctions 100 % natives iOS tant que l'app native n'est pas faite ; le périmètre fonctionnel est donc pensé pour le dénominateur commun PWA.
