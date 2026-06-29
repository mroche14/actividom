import { defineConfig } from "vitest/config";

/**
 * Config Vitest propre au paquet `@actividom/api` (1er harnais de test de l'API).
 *
 * Même rôle que la config de `@actividom/shared` : `pnpm --filter @actividom/api test`
 * (donc `pnpm -r test`) lance `vitest run` depuis ce dossier, et la découverte
 * est bornée aux `*.test.ts` du paquet.
 */
export default defineConfig({
  test: {
    name: "api",
    include: ["src/**/*.test.ts"],
  },
});
