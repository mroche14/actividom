import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { joueurs } from "./joueurs.js";
import { notes } from "./notes.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur, terrain, seance, inscription, carte } from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";

/** Type de la base de test (libsql in-memory) — assignable à `Variables.db`. */
type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/**
 * Test d'intégration de `POST /api/joueurs/me/reevaluation` (P3.3) : « le joueur
 * demande à être réévalué ; il redevient « à noter » aux séances suivantes ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * La route N'EXISTAIT PAS — vrai TDD (RED réel : sans handler, Hono répond 404).
 * On la crée (`joueurs.ts`, montée sous `/api/joueurs`). Le contrat figé par
 * l'orchestrateur : pour le joueur courant (`moi = c.var.joueurId`), poser sur sa
 * `carte` `reevaluationDemandee=true` ET `statut="en_calibration"` (fidélité au
 * glossaire CONTEXT › Réévaluation : la demande « remet son statut à calibrer »).
 * UPSERT pour gérer le joueur sans carte préalable sans planter. Retour 200
 * `{ ok: true }`.
 *
 * Harnais P2.x/P3.x réutilisé (mini-app Hono injectant `db = creerDbDeTest()` +
 * `auth` stub = le joueur courant, piloté par `app.request(...)`). On monte ICI
 * les DEUX routers (`/api/joueurs` ET `/api/notes`) sur la MÊME base pour prouver
 * le « Fait quand » de bout en bout : après la réévaluation d'un calibré, un AUTRE
 * joueur le revoit dans `GET /api/notes/a-noter/:seanceId` (alors qu'avant, calibré,
 * il en était exclu — cf. notes.test.ts, branche `reevaluationDemandee` de a-noter).
 */

/** Auth stub minimale : seule `api.getSession` est utilisée par `requireJoueur`. */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: { getSession: async () => session },
  } as unknown as Auth;
}

/**
 * Mini-app montant joueurs + notes : nécessaire pour le scénario « redevient à
 * noter » (réévaluation via `/api/joueurs`, vérification via `/api/notes`, même `db`).
 */
function appAvec(db: DbDeTest, auth: Auth) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    await next();
  });
  app.route("/api/joueurs", joueurs);
  app.route("/api/notes", notes);
  return app;
}

const J_ME = "j_me";
const J_AUTRE = "j_autre";
const SEANCE_ID = "s_reev";
const JOUR_MS = 86_400_000;

/** POST la demande de réévaluation sous l'identité de `joueurId` (auth stub dédié). */
function demanderReevaluation(db: DbDeTest, joueurId: string) {
  return appAvec(db, authStub({ user: { id: joueurId } })).request(
    "/api/joueurs/me/reevaluation",
    { method: "POST" },
  );
}

/** GET « à noter » pour `seanceId` sous l'identité de `raterId` (le noteur). */
function aNoter(db: DbDeTest, raterId: string, seanceId: string) {
  return appAvec(db, authStub({ user: { id: raterId } })).request(
    `/api/notes/a-noter/${seanceId}`,
  );
}

/** Lit la carte d'un joueur (ou `undefined` si absente). */
async function lireCarte(db: DbDeTest, joueurId: string) {
  const [c] = await db.select().from(carte).where(eq(carte.joueurId, joueurId));
  return c;
}

describe("POST /api/joueurs/me/reevaluation (remet à calibrer + flag de réévaluation)", () => {
  it("carte calibrée => reevaluationDemandee=true ET statut=en_calibration, 200 { ok: true }", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_ME, pseudo: "Moi" });
    // Joueur déjà calibré, sans réévaluation en cours.
    await db
      .insert(carte)
      .values({ joueurId: J_ME, statut: "calibree", reevaluationDemandee: false });

    const res = await demanderReevaluation(db, J_ME);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    // En base : flag levé ET statut remis à calibrer (CONTEXT › Réévaluation).
    const c = await lireCarte(db, J_ME);
    expect(c?.reevaluationDemandee).toBe(true);
    expect(c?.statut).toBe("en_calibration");
  });

  it("redevient « à noter » aux séances suivantes (le Fait quand)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values([
      { id: J_ME, pseudo: "Moi" },
      { id: J_AUTRE, pseudo: "Autre" },
    ]);
    await db.insert(terrain).values({ id: "t_1", nom: "Terrain", lat: 16.24, lng: -61.53 });
    await db.insert(seance).values({
      id: SEANCE_ID,
      terrainId: "t_1",
      organisateurJoueurId: J_AUTRE,
      debut: Date.now() + 7 * JOUR_MS,
    });
    // Les deux sont présents ; j_autre est le noteur, j_me la cible potentielle.
    await db.insert(inscription).values([
      { id: "i_0", seanceId: SEANCE_ID, joueurId: J_ME },
      { id: "i_1", seanceId: SEANCE_ID, joueurId: J_AUTRE },
    ]);
    // j_me est CALIBRÉ ⇒ exclu de « à noter » AVANT la réévaluation.
    await db
      .insert(carte)
      .values({ joueurId: J_ME, statut: "calibree", reevaluationDemandee: false });

    // AVANT : j_autre ne voit PAS j_me à noter (carte figée).
    const avant = await aNoter(db, J_AUTRE, SEANCE_ID);
    expect(avant.status).toBe(200);
    const idsAvant = ((await avant.json()) as Array<{ id: string }>).map((r) => r.id);
    expect(idsAvant).not.toContain(J_ME);

    // j_me demande sa réévaluation.
    expect((await demanderReevaluation(db, J_ME)).status).toBe(200);

    // APRÈS : j_autre revoit j_me à noter (réouverture de la calibration).
    const apres = await aNoter(db, J_AUTRE, SEANCE_ID);
    expect(apres.status).toBe(200);
    const idsApres = ((await apres.json()) as Array<{ id: string }>).map((r) => r.id);
    expect(idsApres).toContain(J_ME);
  });

  it("sans carte préalable => crée la carte (reev=true, en_calibration), 200 (pas d'erreur)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_ME, pseudo: "Moi" });
    // AUCUNE ligne carte seedée (joueur jamais noté).

    const res = await demanderReevaluation(db, J_ME);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    // L'upsert a CRÉÉ la carte avec le bon état.
    const c = await lireCarte(db, J_ME);
    expect(c).toBeDefined();
    expect(c?.reevaluationDemandee).toBe(true);
    expect(c?.statut).toBe("en_calibration");
  });

  it("sans session => 401 (requireJoueur)", async () => {
    const db = await creerDbDeTest();
    const res = await appAvec(db, authStub(null)).request(
      "/api/joueurs/me/reevaluation",
      { method: "POST" },
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });
});
