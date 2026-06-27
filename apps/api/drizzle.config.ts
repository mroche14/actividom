import type { Config } from "drizzle-kit";

// Génère les migrations SQL à partir de src/db/schema.ts.
// Application sur D1 via wrangler (voir scripts db:migrate:*).
export default {
  schema: "./src/db/schema.ts",
  out: "./migrations",
  dialect: "sqlite",
} satisfies Config;
