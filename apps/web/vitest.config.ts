import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * Config Vitest propre à `@swe/web` (1er harnais de test du front).
 *
 * Même rôle que les configs de `@swe/shared` / `@swe/api` : `pnpm --filter
 * @swe/web test` (donc `pnpm -r test`) lance `vitest run` depuis ce dossier.
 * Spécificités front : environnement `jsdom` (DOM en mémoire), plugin React
 * (transforme le JSX), et un setup qui enregistre les matchers `jest-dom`.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    name: "web",
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
