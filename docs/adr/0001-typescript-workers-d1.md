# Backend en TypeScript sur Cloudflare Workers + D1 (et non Python)

## Statut

accepté

## Contexte

L'objectif d'hébergement est une contrainte dure : tout doit tourner sur **Cloudflare Pages + Workers + D1**, gratuitement et de façon pérenne, sans jamais payer. La préférence initiale était un backend Python.

Or les Workers Cloudflare tournent sur un runtime V8 (JavaScript/TypeScript) ou WASM, pas un interpréteur Python natif. Les *Python Workers* existent mais via Pyodide (beta) : support de paquets limité, cold-starts, bindings D1 immatures — fragile pour un objectif « doit durer pour toujours ».

## Décision

Backend en **TypeScript** avec **Hono** (framework natif Workers), **D1** (SQLite serverless) comme base de données. On abandonne Python.

## Pourquoi

- **Seul chemin qui honore la contrainte dure** : 100 % Cloudflare, réellement gratuit à vie, sans cold-start.
- **Aucun avantage Python perdu** : la logique de niveau (« ELO ») n'est qu'une moyenne pondérée de notes — aucun calcul scientifique ni ML ne justifie l'écosystème Python.
- **Langage partagé front/back** : React et le backend en TypeScript → une seule chaîne d'outils, des types partagés bout en bout, moins de friction.
- **Intégration Capacitor** propre (l'app mobile consomme la même API Workers).

## Conséquences

- Toute future logique « lourde » devra rester compatible avec le runtime Workers (pas de dépendances Node natives arbitraires).
- Si un besoin réel de Python apparaît un jour (ML, calcul intensif), il sera isolé dans un service séparé appelé par le Worker, sans remettre en cause le cœur.
