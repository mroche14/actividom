import { defineConfig } from "vitest/config";

/**
 * Runner de tests à la racine du monorepo.
 *
 * `projects` agrège chaque paquet du workspace en un projet Vitest distinct :
 * chaque paquet garde sa propre racine et découvre ses propres `*.test.ts`.
 * Ainsi `pnpm test` (racine) couvre tout le dépôt, tandis que `pnpm -r test`
 * lance le script `test` de chaque paquet indépendamment.
 *
 * Note (Vitest 4) : `test.projects` remplace l'ancien fichier `vitest.workspace.ts`.
 */
export default defineConfig({
  test: {
    projects: ["packages/*"],
  },
});
