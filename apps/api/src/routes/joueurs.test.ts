import { describe, it, expect, vi } from "vitest";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { to99 } from "@actividom/shared";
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

/** GET public de la carte d'un joueur (pas d'auth requise pour cette lecture). */
function lireCarteApi(db: DbDeTest, joueurId: string) {
  return appAvec(db, authStub(null)).request(`/api/joueurs/${joueurId}/carte`);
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
    // P3.5 : la réévaluation borne le nouveau cycle de calibration (`reevalueLe`).
    expect(c?.reevalueLe).toBeTypeOf("number");
    expect(c?.reevalueLe).toBeGreaterThan(0);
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
    expect(c?.reevalueLe).toBeGreaterThan(0); // P3.5 : cycle borné même sans carte préalable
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

/**
 * Test d'intégration de `GET /api/joueurs/:id/carte` (P3.4) : lecture PUBLIQUE
 * de la carte d'un joueur. Contrat figé par l'orchestrateur :
 *  - joueur inexistant ⇒ 404 `{ error: "Joueur introuvable" }` ;
 *  - joueur AVEC ligne `carte` ⇒ 200, la carte agrégée (axes 0..99, global,
 *    fair-play, nbNotes, statut, reevaluationDemandee) ;
 *  - joueur SANS carte (jamais noté) ⇒ 200, carte PROVISOIRE par défaut
 *    (tout null, nbNotes 0, statut "en_calibration"), PAS de 404 — le joueur
 *    existe (invariant « sans carte = en calibration », cf. a-noter / P3.1).
 *
 * Forme de réponse identique entre carte calibrée et carte provisoire (mêmes
 * clés, `updatedAt` interne exclu) ⇒ on asserte par `toEqual` exact.
 */
describe("GET /api/joueurs/:id/carte (carte calibrée ou provisoire)", () => {
  it("carte calibrée => 200 avec axes 0..99, global, fair-play, statut calibree", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: "j_cal", pseudo: "Calibré" });
    await db.insert(carte).values({
      joueurId: "j_cal",
      statut: "calibree",
      vitesse: 80,
      technique: 75,
      passe: 70,
      defense: 60,
      physique: 85,
      noteGlobale: 78,
      fairPlay: 90,
      nbNotes: 3,
      reevaluationDemandee: false,
    });

    const res = await lireCarteApi(db, "j_cal");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      joueurId: "j_cal",
      vitesse: 80,
      technique: 75,
      passe: 70,
      defense: 60,
      physique: 85,
      fairPlay: 90,
      noteGlobale: 78,
      nbNotes: 3,
      statut: "calibree",
      reevaluationDemandee: false,
    });
  });

  it("carte en calibration (1 note) => 200, statut en_calibration", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: "j_encal", pseudo: "EnCalib" });
    await db.insert(carte).values({
      joueurId: "j_encal",
      statut: "en_calibration",
      vitesse: 50,
      technique: 55,
      passe: 52,
      defense: 48,
      physique: 60,
      noteGlobale: 53,
      fairPlay: 70,
      nbNotes: 1,
    });

    const res = await lireCarteApi(db, "j_encal");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      joueurId: "j_encal",
      vitesse: 50,
      technique: 55,
      passe: 52,
      defense: 48,
      physique: 60,
      fairPlay: 70,
      noteGlobale: 53,
      nbNotes: 1,
      statut: "en_calibration",
      reevaluationDemandee: false,
    });
  });

  it("joueur sans carte => 200, carte provisoire par défaut (axes/global null, nbNotes 0)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: "j_vierge", pseudo: "Vierge" });
    // AUCUNE ligne carte seedée (joueur jamais noté).

    const res = await lireCarteApi(db, "j_vierge");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      joueurId: "j_vierge",
      vitesse: null,
      technique: null,
      passe: null,
      defense: null,
      physique: null,
      fairPlay: null,
      noteGlobale: null,
      nbNotes: 0,
      statut: "en_calibration",
      reevaluationDemandee: false,
    });
  });

  it("joueur inexistant => 404 { error: \"Joueur introuvable\" }", async () => {
    const db = await creerDbDeTest();
    const res = await lireCarteApi(db, "inconnu");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Joueur introuvable" });
  });
});

/**
 * Test d'intégration de BOUT EN BOUT du cycle de réévaluation (P3.5), via l'API
 * réelle (`POST /api/joueurs/me/reevaluation` → `POST /api/notes` → `recomputeCarte`
 * → `GET /api/notes/a-noter`), sur la même base. Il prouve que `reevalueLe` posé
 * par l'endpoint FLUE bien jusqu'au scoping de `recomputeCarte`, et que l'état
 * « à noter » suit le cycle.
 *
 * DÉTERMINISME : ici `note.createdAt` et `carte.reevalueLe` viennent de `Date.now()`
 * (au cœur de l'API, pas pilotables par paramètre). On fixe donc l'horloge avec
 * `vi.useFakeTimers({ toFake: ["Date"] })` — on ne fake QUE `Date` (les timers/IO
 * de libsql restent réels, donc les `await db…` ne se bloquent pas) — et on avance
 * le temps entre les phases pour que la frontière `createdAt >= reevalueLe` soit
 * franche : cycle 0 à T=1000, réévaluation à T=2000, cycle 1 à T=3000/4000.
 */
const J_CIBLE = "cible";
const J_R1 = "r1";
const J_R2 = "r2";
const J_R3 = "r3";
const J_OBS = "r_obs"; // observateur inscrit qui ne note jamais (sonde « a-noter »)
const S_A = "s_a"; // séance du cycle 0
const S_B = "s_b"; // séance du cycle 1 (après réévaluation)

/** Corps `createNoteSchema` valide : 5 axes imbriqués + fairPlay, tous à `v` (1..5). */
function corpsNote(seanceId: string, cibleJoueurId: string, v: number) {
  return {
    seanceId,
    cibleJoueurId,
    axes: { vitesse: v, technique: v, passe: v, defense: v, physique: v },
    fairPlay: v,
  };
}

/** POST une note sous l'identité de `raterId`, sur le `db` partagé. */
function posterNote(db: DbDeTest, raterId: string, corps: unknown) {
  return appAvec(db, authStub({ user: { id: raterId } })).request("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
  });
}

/** Vrai si `a-noter` (séance `s`, sous l'identité `obs`) contient la cible. */
async function cibleEstANoter(db: DbDeTest, obs: string, s: string) {
  const res = await aNoter(db, obs, s);
  const ids = ((await res.json()) as Array<{ id: string }>).map((r) => r.id);
  return ids.includes(J_CIBLE);
}

/** Seede cible + 3 raters + 1 observateur, un terrain et 2 séances ; tous inscrits aux deux. */
async function semerDeuxSeances(db: DbDeTest) {
  await db
    .insert(joueur)
    .values([J_CIBLE, J_R1, J_R2, J_R3, J_OBS].map((id) => ({ id, pseudo: id })));
  await db.insert(terrain).values({ id: "t_1", nom: "Terrain", lat: 16.24, lng: -61.53 });
  await db.insert(seance).values([
    { id: S_A, terrainId: "t_1", organisateurJoueurId: J_R1, debut: Date.now() },
    { id: S_B, terrainId: "t_1", organisateurJoueurId: J_R1, debut: Date.now() + JOUR_MS },
  ]);
  const inscriptions = [S_A, S_B].flatMap((s) =>
    [J_CIBLE, J_R1, J_R2, J_R3, J_OBS].map((joueurId, i) => ({
      id: `i_${s}_${i}`,
      seanceId: s,
      joueurId,
    })),
  );
  await db.insert(inscription).values(inscriptions);
}

describe("Cycle de réévaluation de bout en bout (scoping recomputeCarte + purge + a-noter)", () => {
  it("seules les notes du nouveau cycle comptent ; le flag se purge à la recalibration", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(1000);
      const db = await creerDbDeTest();
      await semerDeuxSeances(db);

      // --- Cycle 0 : 3 raters notent la cible à 2 (séance A) ⇒ calibrée (global 40).
      for (const r of [J_R1, J_R2, J_R3]) {
        expect((await posterNote(db, r, corpsNote(S_A, J_CIBLE, 2))).status).toBe(201);
      }
      const c0 = await lireCarte(db, J_CIBLE);
      expect(c0?.statut).toBe("calibree");
      expect(c0?.noteGlobale).toBe(to99(2)); // 40
      expect(c0?.reevaluationDemandee).toBe(false);

      // --- Réévaluation (la cible se fait réévaluer) ⇒ reevalueLe=2000, à noter de nouveau.
      vi.setSystemTime(2000);
      expect((await demanderReevaluation(db, J_CIBLE)).status).toBe(200);
      const cr = await lireCarte(db, J_CIBLE);
      expect(cr?.reevalueLe).toBe(2000);
      expect(cr?.reevaluationDemandee).toBe(true);
      expect(cr?.statut).toBe("en_calibration");
      // a-noter : l'observateur revoit la cible après réévaluation.
      expect(await cibleEstANoter(db, J_OBS, S_B)).toBe(true);

      // --- Cycle 1 : 1 rater note à 5 (séance B) ⇒ 1 rater DU CYCLE ⇒ encore en calibration.
      vi.setSystemTime(3000);
      expect((await posterNote(db, J_R1, corpsNote(S_B, J_CIBLE, 5))).status).toBe(201);
      const c1 = await lireCarte(db, J_CIBLE);
      expect(c1?.nbNotes).toBe(1); // les 3 anciennes notes (cycle 0) sont ignorées
      expect(c1?.statut).toBe("en_calibration");
      expect(c1?.reevaluationDemandee).toBe(true); // flag NON purgé
      expect(c1?.noteGlobale).toBe(to99(5)); // 99 — valeurs du nouveau cycle (distinct de 40)
      expect(await cibleEstANoter(db, J_OBS, S_B)).toBe(true); // toujours à noter

      // --- Cycle 1 complété : 2 raters de plus ⇒ 3 raters du cycle ⇒ recalibrée + purge.
      vi.setSystemTime(4000);
      for (const r of [J_R2, J_R3]) {
        expect((await posterNote(db, r, corpsNote(S_B, J_CIBLE, 5))).status).toBe(201);
      }
      const c2 = await lireCarte(db, J_CIBLE);
      expect(c2?.nbNotes).toBe(3); // 3 raters DU CYCLE (et non 6 notes au total)
      expect(c2?.statut).toBe("calibree");
      expect(c2?.reevaluationDemandee).toBe(false); // FLAG PURGÉ à la recalibration
      expect(c2?.noteGlobale).toBe(to99(5)); // 99 — remplace l'ancienne calibration (40)
      // a-noter : la cible recalibrée (reev purgé) SORT de « à noter ».
      expect(await cibleEstANoter(db, J_OBS, S_B)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
