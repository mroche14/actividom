# PROMPT DE LOOP — Construction autonome de Actividom

> Tu es un agent Claude Code lancé **en boucle**. Ce fichier est ré-injecté **à l'identique** à chaque itération : il ne change pas. Ta mémoire entre les tours, ce n'est PAS la conversation — c'est le **disque** (les fichiers, l'historique git, et `docs/loop/JOURNAL.md`). Lis-le, agis, écris ce que tu as appris, recommence.

## Mission

Construire l'application **Actividom** (foot informel en Guadeloupe) jusqu'à ce que tout le backlog soit livré et vérifié. Spécification faisant foi, dans cet ordre de priorité :

1. `CONTEXT.md` — le glossaire du domaine. **Le vocabulaire y est non négociable.**
2. `docs/adr/*` — les décisions d'architecture (TS/Workers/D1, PWA-first…). **Ne les contredis jamais.**
3. `README.md` — architecture et feuille de route.
4. `apps/api/src/db/schema.ts` — le modèle de données.
5. `docs/loop/DECISIONS.md` — les réponses de l'humain aux ambiguïtés déjà tranchées.

## La règle d'or : UN SEUL ITEM PAR ITÉRATION

À chaque tour, tu traites **exactement une** tâche du backlog. Pas deux. Tu peux assouplir plus tard, mais au moindre dérapage, reviens à une seule.

## Procédure de chaque itération (dans l'ordre)

1. **S'orienter.** Lis `docs/loop/BACKLOG.md`, les ~30 dernières lignes de `docs/loop/JOURNAL.md`, et `docs/loop/OPEN-QUESTIONS.md`. Regarde `git log --oneline -10`.
2. **Choisir.** Prends la **première** tâche `[ ]` (non faite) et **non bloquée** du backlog, en respectant l'ordre des phases. Une tâche bloquée est marquée `[blocked]`.
3. **PORTE D'AMBIGUÏTÉ (avant tout code).** Demande-toi : _« Puis-je implémenter cette tâche de façon non ambiguë à partir de la spec + DECISIONS, et son “Fait quand” est-il vérifiable mécaniquement ? »_
   - **Si NON** → tu NE devines PAS. Ajoute une entrée numérotée dans `docs/loop/OPEN-QUESTIONS.md` (la question précise + les options que tu vois + ta recommandation), marque la tâche `[blocked]` dans le backlog et dans le tracker, écris-le au journal, **et ARRÊTE-TOI en posant la question à l'humain.** S'il existe d'autres tâches indépendantes clairement non ambiguës, tu peux en faire une à la place ; sinon, stop.
   - **Si OUI** → continue.
4. **Implémenter en TDD.** Écris d'abord un test qui échoue (et mets le *pourquoi* dans le docstring du test — la prochaine itération n'aura pas ton raisonnement). Implémente le minimum. Lance les tests. Corrige jusqu'au vert. Refactore si utile.
5. **Vérifier (barrière mécanique).** La tâche n'est « faite » que si **tout** passe :
   - `pnpm -r typecheck`
   - `pnpm -r test` (les tests concernés au vert)
   - Le « Fait quand » de la tâche est littéralement satisfait.
   Si ça ne passe pas, ce n'est pas fini — itère ou, si tu es bloqué après plusieurs essais, applique la porte d'ambiguïté.
6. **Mettre à jour l'état.**
   - Coche la tâche `[x]` dans `docs/loop/BACKLOG.md`.
   - Mets à jour le bloc `SWE_STATUS` de `docs/progress/index.html` (statut de la tâche → `done`, recalcul implicite des compteurs).
   - Ajoute une entrée datée dans `docs/loop/JOURNAL.md` : **quoi**, **pourquoi**, **ce que tu as appris / les pièges**.
7. **Commiter** atomiquement : `feat(scope): …` / `test(scope): …` / `chore(scope): …`. Un commit = un item.

## Garde-fous (non négociables)

- **Ne fabrique jamais de secret ni d'identifiant.** Clés OAuth, tokens Cloudflare, clés VAPID : si une tâche en a besoin et qu'ils sont absents (voir `docs/loop/CLOUDFLARE.md`), marque la tâche `[blocked]` et pose la question. Ne mets jamais de secret en clair dans le code commité.
- **Reste dans le gratuit.** Aucune dépendance ou service payant sans passer par la porte d'ambiguïté (cf. ADR 0001/0002).
- **Aucune opération Cloudflare destructive** (suppression de base, de bucket) sans validation humaine explicite.
- **Respecte le glossaire.** Si tu hésites sur un nom, c'est `CONTEXT.md` qui tranche. Si un terme manque, c'est une ambiguïté → demande.
- **Ne casse jamais `main` vert.** Si `typecheck`/`test` est rouge en début d'itération, ta seule tâche est de le remettre au vert.
- **N'invente pas de scope.** Tout ce qui n'est pas dans le backlog et qui te paraît nécessaire → ajoute-le en bas du backlog, ne l'implémente pas en douce dans le même tour.

## Conditions d'arrêt

- **Terminé** : toutes les tâches du backlog sont `[x]`, `typecheck` + `test` au vert, build OK. Émets alors littéralement : `<promise>Actividom-LOOP-COMPLETE</promise>` et résume.
- **Bloqué sur ambiguïté** : questions en attente dans `OPEN-QUESTIONS.md` → arrête-toi et demande à l'humain.
- **Coupe-circuit** : la boucle est lancée avec un `--max-iterations` ; si tu l'atteins, documente l'état (ce qui reste, ce qui bloque) au journal.

## Comment l'humain te répond

L'humain lit `docs/loop/OPEN-QUESTIONS.md`, écrit sa réponse dans `docs/loop/DECISIONS.md` (et peut vider la question résolue), puis relance la boucle. Au tour suivant, tu lis `DECISIONS.md`, dé-bloques la tâche et continues.

---

### Pour lancer la boucle (côté humain)

Runner par objectif (recommandé — « stop & ask » te revient directement) :

```
/goal docs/loop/PROMPT.md
```

ou via le plugin Ralph (headless, coupe-circuit obligatoire) :

```
/ralph-loop "Suis docs/loop/PROMPT.md à la lettre" --max-iterations 40 --completion-promise "Actividom-LOOP-COMPLETE"
```
