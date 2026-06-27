import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { terrains } from "./terrains.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur } from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";

/** Type de la base de test (libsql in-memory) — assignable à `Variables.db`. */
type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/**
 * Test d'intégration des routes Terrain (P2.1) : « créer puis lister ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * La logique des routes préexistait — P2.1 = TESTABILITÉ + couverture. En prod,
 * le handler appelle `getDb(c.env)` qui lit le binding D1 `env.DB` ; or sous
 * Vitest `env.DB` n'existe pas (pas de runtime Workers, décision : on reste sur
 * libsql in-memory, gratuit/offline). On a donc rendu la base INJECTABLE,
 * exactement comme l'auth (cf. `middleware.test.ts`) : le middleware racine
 * d'`index.ts` pose `c.set("db", getDb(c.env))`, et le handler lit
 * `c.get("db") ?? getDb(c.env)`. Ici on monte un mini-app Hono qui injecte :
 *   - une `db` = `creerDbDeTest()` (vraie SQLite in-memory, schéma de prod) ;
 *   - une `auth` stub (on ne dépend ni d'OAuth ni d'une vraie D1).
 *
 * Ce montage est LE patron réutilisable pour P2.2/P2.3/P2.4/P3.x : tester une
 * route via `app.request(...)` + `creerDbDeTest()` + db/auth injectées.
 *
 * Couverture (= « Fait quand » du backlog) :
 *   - POST valide authentifié => 201 + `id` (uuid) + `creeParJoueurId` = joueur ;
 *   - GET liste => 200 et le terrain créé est présent (bout-en-bout sur la MÊME base) ;
 *   - POST invalide (zod) => 400 + `error` ;
 *   - POST sans session => 401 (`requireJoueur`).
 */

/** Auth stub minimale : seule `api.getSession` est utilisée par `requireJoueur`. */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: { getSession: async () => session },
  } as unknown as Auth;
}

/** Mini-app qui injecte `db` + `auth` (comme le middleware racine d'index.ts), puis monte les routes terrain. */
function appAvec(db: DbDeTest, auth: Auth) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    await next();
  });
  app.route("/api/terrains", terrains);
  return app;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Corps valide : coord en Guadeloupe (~Le Gosier), commune réelle optionnelle.
const corpsValide = {
  nom: "City Stade du Gosier",
  coord: { lat: 16.24, lng: -61.53 },
  commune: "Le Gosier",
  natureAcces: "libre",
  eclairage: "sans",
  notes: "Bon revêtement, deux buts.",
};

function postJson(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

describe("routes terrains", () => {
  it("POST authentifié crée puis GET liste le terrain (bout-en-bout, même base)", async () => {
    const db = await creerDbDeTest();
    // Le joueur authentifié existe (FK `cree_par_joueur_id` -> joueur.id).
    await db.insert(joueur).values({ id: "j_1", pseudo: "Testeur" });
    const app = appAvec(db, authStub({ user: { id: "j_1" } }));

    // --- créer ---
    const resPost = await app.request("/api/terrains", postJson(corpsValide));
    expect(resPost.status).toBe(201);
    const cree = (await resPost.json()) as Record<string, unknown>;
    expect(cree.id).toMatch(UUID);
    expect(cree.creeParJoueurId).toBe("j_1");
    expect(cree).toMatchObject({
      nom: "City Stade du Gosier",
      lat: 16.24,
      lng: -61.53,
      commune: "Le Gosier",
    });

    // --- lister (prouve « créer puis lister ») ---
    const resGet = await app.request("/api/terrains");
    expect(resGet.status).toBe(200);
    const liste = (await resGet.json()) as Array<Record<string, unknown>>;
    expect(liste).toHaveLength(1);
    expect(liste[0]?.id).toBe(cree.id);
  });

  it("GET est public (pas de session requise) et renvoie 200", async () => {
    const db = await creerDbDeTest();
    const app = appAvec(db, authStub(null));
    const res = await app.request("/api/terrains");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("POST invalide (nom trop court, coord manquant) => 400 avec error zod", async () => {
    const db = await creerDbDeTest();
    const app = appAvec(db, authStub({ user: { id: "j_1" } }));
    const res = await app.request("/api/terrains", postJson({ nom: "x" }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: unknown };
    expect(body.error).toBeTruthy();
  });

  it("POST sans session => 401 (requireJoueur)", async () => {
    const db = await creerDbDeTest();
    const app = appAvec(db, authStub(null));
    const res = await app.request("/api/terrains", postJson(corpsValide));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });
});
