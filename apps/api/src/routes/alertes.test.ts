import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { COMMUNES_GUADELOUPE } from "@actividom/shared";
import { alertes } from "./alertes.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur, alerte } from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";

/** Type de la base de test (libsql in-memory) — assignable à `Variables.db`. */
type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/**
 * Test d'intégration des routes Alertes (P4.3) : `GET`/`POST /api/alertes`.
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * La logique de route PRÉEXISTAIT (`alertes.ts`) — P4.3 = TESTABILITÉ +
 * couverture du « Fait quand » (création testée, conversion minutes→km vérifiée).
 * En prod les handlers appelaient `getDb(c.env)` (binding D1 `env.DB`), absent
 * sous Vitest. On a donc rendu la base INJECTABLE (`c.get("db") ?? getDb(c.env)`,
 * sur les DEUX handlers de `alertes.ts`). On monte ici un mini-app Hono qui
 * injecte `db` (= `creerDbDeTest()`, vraie SQLite in-memory) + une `auth` stub
 * (= le joueur courant), puis on exerce les routes via `app.request(...)`.
 * Patron repris de P2.x→P3.x (terrains/seances/notes.test.ts).
 *
 * INVARIANTS éprouvés ici (le « Fait quand ») :
 *   - conversion « X minutes » → rayon km au CŒUR : `rayonMinutes:60 ⇒ rayonKm 35`
 *     (60 min × 35 km/h ÷ 60), `rayonMinutes:30 ⇒ 17.5` ; un `rayonKm` fourni
 *     directement N'EST PAS converti (`rayonKm:12 ⇒ 12`) ;
 *   - les `communes` sont persistées en JSON (chaîne) — relues + `JSON.parse` ;
 *   - le `.refine` du schéma rejette un corps vide (ni centre+rayon, ni communes) ⇒ 400 ;
 *   - `GET /` ne renvoie QUE les alertes du joueur courant (filtre `joueurId`) ;
 *   - 401 sans session (`requireJoueur`), en GET comme en POST.
 */

/** Auth stub minimale : seule `api.getSession` est utilisée par `requireJoueur`. */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: { getSession: async () => session },
  } as unknown as Auth;
}

/** Mini-app qui injecte `db` + `auth` (comme le middleware racine d'index.ts), puis monte les routes alertes. */
function appAvec(db: DbDeTest, auth: Auth) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    await next();
  });
  app.route("/api/alertes", alertes);
  return app;
}

/** POST une alerte sous l'identité de `joueurId` (auth stub dédié), sur le `db` partagé. */
function posterAvec(db: DbDeTest, joueurId: string, corps: unknown) {
  return appAvec(db, authStub({ user: { id: joueurId } })).request("/api/alertes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
  });
}

const J_1 = "j_1";
const J_2 = "j_2";
const CENTRE = { lat: 16.24, lng: -61.53 }; // Guadeloupe (cohérent avec les autres tests)
/** Une commune valide tirée de la donnée de référence — robuste si la liste change. */
const COMMUNE_VALIDE = COMMUNES_GUADELOUPE[10]; // "Le Gosier"

/** Lit la seule alerte d'un joueur ; absente ⇒ jette (échec clair : l'insert n'a pas eu lieu). */
async function lireAlerte(db: DbDeTest, joueurId: string) {
  const [a] = await db.select().from(alerte).where(eq(alerte.joueurId, joueurId));
  if (!a) throw new Error(`alerte absente pour ${joueurId}`);
  return a;
}

describe("POST /api/alertes (création : conversion minutes→km, km direct, communes, refine)", () => {
  it("rayonMinutes:60 => 201 et rayonKm === 35 en base (60 min × 35 km/h ÷ 60)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });

    const res = await posterAvec(db, J_1, { centre: CENTRE, rayonMinutes: 60 });
    expect(res.status).toBe(201);

    // Cœur du « Fait quand » : la conversion minutes→km a bien eu lieu, persistée.
    const a = await lireAlerte(db, J_1);
    expect(a.rayonKm).toBe(35);
    expect(a.centreLat).toBe(CENTRE.lat);
    expect(a.centreLng).toBe(CENTRE.lng);
  });

  it("rayonMinutes:30 => rayonKm === 17.5 (conversion proportionnelle)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });

    expect((await posterAvec(db, J_1, { centre: CENTRE, rayonMinutes: 30 })).status).toBe(201);
    expect((await lireAlerte(db, J_1)).rayonKm).toBe(17.5);
  });

  it("rayonKm:12 (direct) => rayonKm === 12, AUCUNE conversion", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });

    expect((await posterAvec(db, J_1, { centre: CENTRE, rayonKm: 12 })).status).toBe(201);
    expect((await lireAlerte(db, J_1)).rayonKm).toBe(12);
  });

  it("communes => 201 et communes stocké en JSON (relu + JSON.parse = le tableau)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });

    const res = await posterAvec(db, J_1, { communes: [COMMUNE_VALIDE] });
    expect(res.status).toBe(201);

    const a = await lireAlerte(db, J_1);
    // Persisté en chaîne JSON (colonne `text`), pas en tableau natif.
    expect(typeof a.communes).toBe("string");
    expect(JSON.parse(a.communes!)).toEqual([COMMUNE_VALIDE]);
    expect(a.rayonKm).toBeNull(); // pas de centre+rayon ⇒ pas de rayon
  });

  it("corps vide {} (ni centre+rayon, ni communes) => 400 (refine), rien en base", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });

    const res = await posterAvec(db, J_1, {});
    expect(res.status).toBe(400);
    expect(await db.select().from(alerte)).toHaveLength(0);
  });

  it("sans session => 401 (requireJoueur), rien en base", async () => {
    const db = await creerDbDeTest();
    const res = await appAvec(db, authStub(null)).request("/api/alertes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ centre: CENTRE, rayonMinutes: 60 }),
    });
    expect(res.status).toBe(401);
    expect(await db.select().from(alerte)).toHaveLength(0);
  });
});

describe("GET /api/alertes (ne renvoie que MES alertes)", () => {
  it("filtre par joueur courant : j_1 ne voit pas l'alerte de j_2", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values([
      { id: J_1, pseudo: "Moi" },
      { id: J_2, pseudo: "Autre" },
    ]);
    await db.insert(alerte).values([
      { id: "a_1", joueurId: J_1, rayonKm: 10, centreLat: CENTRE.lat, centreLng: CENTRE.lng },
      { id: "a_2", joueurId: J_2, rayonKm: 20, centreLat: CENTRE.lat, centreLng: CENTRE.lng },
    ]);

    const res = await appAvec(db, authStub({ user: { id: J_1 } })).request("/api/alertes");
    expect(res.status).toBe(200);
    const rows = (await res.json()) as Array<{ id: string; joueurId: string }>;

    // Cœur du « Fait quand » GET : exactement l'alerte de j_1, pas celle de j_2.
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("a_1");
    expect(rows.some((r) => r.joueurId === J_2)).toBe(false);
  });

  it("sans session => 401 (requireJoueur)", async () => {
    const db = await creerDbDeTest();
    const res = await appAvec(db, authStub(null)).request("/api/alertes");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });
});

describe("DELETE /api/alertes/:id (suppression OWNER-ONLY)", () => {
  /** Supprime l'alerte `id` sous l'identité de `joueurId`, sur le `db` partagé. */
  function supprimerAvec(db: DbDeTest, joueurId: string | null, id: string) {
    const auth = authStub(joueurId ? { user: { id: joueurId } } : null);
    return appAvec(db, auth).request(`/api/alertes/${id}`, { method: "DELETE" });
  }

  it("le propriétaire supprime SON alerte => 200 {ok} et elle disparaît de la base", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });
    await db.insert(alerte).values({
      id: "a_1", joueurId: J_1, rayonKm: 10, centreLat: CENTRE.lat, centreLng: CENTRE.lng,
    });

    const res = await supprimerAvec(db, J_1, "a_1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    // Cœur du « Fait quand » : la ligne a réellement disparu.
    expect(await db.select().from(alerte)).toHaveLength(0);
  });

  it("un AUTRE joueur NE PEUT PAS supprimer mon alerte => 404 et l'alerte SUBSISTE", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values([
      { id: J_1, pseudo: "Moi" },
      { id: J_2, pseudo: "Autre" },
    ]);
    await db.insert(alerte).values({
      id: "a_1", joueurId: J_1, rayonKm: 10, centreLat: CENTRE.lat, centreLng: CENTRE.lng,
    });

    // j_2 tente d'effacer l'alerte de j_1 : refusé (filtre joueurId au WHERE).
    const res = await supprimerAvec(db, J_2, "a_1");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Alerte introuvable" });

    // Sécurité : la ligne de j_1 est toujours là.
    const [restante] = await db.select().from(alerte).where(eq(alerte.id, "a_1"));
    expect(restante?.joueurId).toBe(J_1);
  });

  it("alerte inexistante => 404 (même message, pas de fuite d'existence)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });

    const res = await supprimerAvec(db, J_1, "inconnue");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Alerte introuvable" });
  });

  it("sans session => 401 (requireJoueur), rien supprimé", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Moi" });
    await db.insert(alerte).values({
      id: "a_1", joueurId: J_1, rayonKm: 10, centreLat: CENTRE.lat, centreLng: CENTRE.lng,
    });

    const res = await supprimerAvec(db, null, "a_1");
    expect(res.status).toBe(401);
    expect(await db.select().from(alerte)).toHaveLength(1); // intacte
  });
});
