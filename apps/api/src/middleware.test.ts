import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { requireJoueur } from "./middleware.js";
import type { Auth } from "./auth.js";
import type { Env, Variables } from "./types.js";

/**
 * Test d'intégration du middleware `requireJoueur` (P1.2).
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * P1.2 remplace l'ancien en-tête de DEV `x-joueur-id` par l'extraction de la
 * session Better Auth. On veut prouver le contrat de sortie SANS dépendre
 * d'OAuth ni d'une vraie base D1 :
 *   - on stube UNIQUEMENT la frontière Better Auth (`auth.api.getSession`),
 *     instance injectée dans le contexte Hono via la variable `auth`
 *     (exactement comme le middleware racine de `index.ts` en production) ;
 *   - on exerce le VRAI middleware sur une route de test `GET /protege`.
 * Les deux cas couvrent le « Fait quand » du backlog :
 *   - pas de session valide (getSession -> null) => 401 ;
 *   - session présente => 200 et `joueurId === user.id`.
 *
 * NOTE P2.1 : tester les routes CRUD (terrains/seances/...) exigera une vraie
 * D1 de test (cf. JOURNAL) — hors-scope ici, on ne touche aucune base.
 */

/**
 * Fabrique une auth stub minimale : seule `api.getSession` est utilisée par le
 * middleware. Le cast `as unknown as Auth` reste fidèle au type attendu côté
 * contexte sans avoir à réimplémenter toute la surface de Better Auth.
 */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: {
      getSession: async () => session,
    },
  } as unknown as Auth;
}

function appAvec(auth: Auth) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  // Injecte l'auth stub AVANT le middleware testé, comme le ferait le
  // middleware racine de `index.ts` en production.
  app.use("*", async (c, next) => {
    c.set("auth", auth);
    await next();
  });
  app.get("/protege", requireJoueur, (c) =>
    c.json({ joueurId: c.get("joueurId") }),
  );
  return app;
}

describe("requireJoueur", () => {
  it("renvoie 401 quand aucune session valide n'est trouvée", async () => {
    const app = appAvec(authStub(null));
    const res = await app.request("/protege");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });

  it("pose joueurId === user.id quand une session est présente", async () => {
    const app = appAvec(authStub({ user: { id: "u_123" } }));
    const res = await app.request("/protege");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ joueurId: "u_123" });
  });
});
