import { createMiddleware } from "hono/factory";
import type { Env, Variables } from "./types.js";

/**
 * Exige un joueur authentifié et pose `joueurId` dans le contexte.
 *
 * ⚠️ SKELETON : en attendant le branchement complet de Better Auth, on lit
 * l'en-tête `x-joueur-id` (DEV UNIQUEMENT). À remplacer par l'extraction de
 * la session Better Auth (createAuth(c.env).api.getSession).
 */
export const requireJoueur = createMiddleware<{
  Bindings: Env;
  Variables: Variables;
}>(async (c, next) => {
  const devJoueur = c.req.header("x-joueur-id");
  if (!devJoueur) {
    return c.json({ error: "Non authentifié" }, 401);
  }
  c.set("joueurId", devJoueur);
  await next();
});
