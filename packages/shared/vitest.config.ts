import { defineConfig } from "vitest/config";

/**
 * Config Vitest propre au paquet `@actividom/shared`.
 *
 * Sa présence sert deux usages :
 * - `pnpm --filter @actividom/shared test` (et donc `pnpm -r test`) lance `vitest run`
 *   depuis ce dossier : Vitest s'arrête sur CETTE config et borne la découverte
 *   aux tests du paquet (au lieu de remonter jusqu'à la config racine).
 * - la config racine l'agrège comme un « project » via le glob `packages/*`.
 */
export default defineConfig({
  test: {
    name: "shared",
    include: ["src/**/*.test.ts"],
  },
});
