import { createMiddleware } from "hono/factory";
import { createAuth } from "./auth.js";
import type { Env, Variables } from "./types.js";

/**
 * Exige un joueur authentifié et pose `joueurId` dans le contexte.
 *
 * Extrait la session via Better Auth (`auth.api.getSession`, lecture du cookie
 * de session) :
 *   - aucune session valide  => 401 `{ error: "Non authentifié" }` ;
 *   - session présente       => `c.set("joueurId", session.user.id)` puis `next()`.
 *
 * L'instance Better Auth est lue depuis le contexte (`c.get("auth")`, posée par
 * le middleware racine d'`index.ts`) ; à défaut on la crée à la volée. Ce point
 * d'injection permet aux tests de stuber `getSession` sans réseau ni vraie D1.
 *
 * Rappel : `joueur.id === user.id`. Le PROFIL `joueur` peut ne pas encore
 * exister (sa création est P1.3) — ce middleware ne fait que poser l'identité.
 */
export const requireJoueur = createMiddleware<{
  Bindings: Env;
  Variables: Variables;
}>(async (c, next) => {
  const auth = c.get("auth") ?? createAuth(c.env);
  const result = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!result) {
    return c.json({ error: "Non authentifié" }, 401);
  }
  c.set("joueurId", result.user.id);
  await next();
});
