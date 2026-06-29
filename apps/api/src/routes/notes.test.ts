import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { to99 } from "@actividom/shared";
import { notes } from "./notes.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur, terrain, seance, inscription, carte, note } from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";

/** Type de la base de test (libsql in-memory) — assignable à `Variables.db`. */
type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/**
 * Test d'intégration de `GET /api/notes/a-noter/:seanceId` (P3.1) : « présents
 * encore en calibration, non déjà notés par moi ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * La logique de route PRÉEXISTAIT (`notes.ts` l.17-56) — P3.1 = TESTABILITÉ +
 * couverture du « Fait quand ». En prod le handler appelait `getDb(c.env)`
 * (binding D1 `env.DB`), absent sous Vitest. On a donc rendu la base INJECTABLE
 * (`c.get("db") ?? getDb(c.env)`, sur les DEUX handlers de `notes.ts` pour la
 * cohérence du fichier, même si `POST /` relève de P3.2). On monte ici un
 * mini-app Hono qui injecte `db` (= `creerDbDeTest()`, vraie SQLite in-memory) +
 * une `auth` stub (= le joueur courant `moi`), puis on exerce la route via
 * `app.request(...)`. Patron repris de P2.1→P2.4 (terrains/seances.test.ts).
 *
 * INVARIANT clé éprouvé ici : « sans carte = en calibration ». Un joueur encore
 * jamais noté n'a PAS de ligne `carte` ; le handler le traite comme éligible
 * (`!carte || statut === "en_calibration" || reevaluationDemandee`). Donc la
 * matrice distingue trois familles d'INCLUS (en calibration / sans carte / en
 * réévaluation) et trois familles d'EXCLUS (soi / calibré / déjà-noté).
 *
 * MATRICE (tous inscrits à la MÊME séance, `moi = j_moi`) :
 *   - j_moi    (inscrit)                                ⇒ EXCLU  (pas d'auto-note)
 *   - j_cal    (inscrit, carte calibree)               ⇒ EXCLU  (calibré)
 *   - j_deja   (inscrit, en_calibration, déjà noté par moi sur CETTE séance) ⇒ EXCLU
 *   - j_encal  (inscrit, carte en_calibration)         ⇒ INCLUS
 *   - j_nocarte(inscrit, AUCUNE carte)                 ⇒ INCLUS (sans carte = en calibration)
 *   - j_reev   (inscrit, carte calibree MAIS reevaluationDemandee=true) ⇒ INCLUS
 *   - j_absent (NON inscrit, en_calibration)           ⇒ EXCLU  (pas présent)
 *
 * Couverture : l'ensemble des `id` renvoyés === {j_encal, j_nocarte, j_reev}
 * exactement (200) ; 401 sans session (`requireJoueur`) ; liste vide quand
 * aucun présent n'est éligible (`[]`).
 */

/** Auth stub minimale : seule `api.getSession` est utilisée par `requireJoueur`. */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: { getSession: async () => session },
  } as unknown as Auth;
}

/** Mini-app qui injecte `db` + `auth` (comme le middleware racine d'index.ts), puis monte les routes notes. */
function appAvec(db: DbDeTest, auth: Auth) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    await next();
  });
  app.route("/api/notes", notes);
  return app;
}

const SEANCE_ID = "s_1";
const J_ORG = "j_org";
const J_MOI = "j_moi";
const JOUR_MS = 86_400_000;

/** Les 5 axes (1..5) + fair-play d'une note — colonnes NOT NULL, valeurs arbitraires. */
const AXES = { vitesse: 3, technique: 3, passe: 3, defense: 3, physique: 3, fairPlay: 3 };

/**
 * Seede la matrice d'exclusion/inclusion sous une séance unique :
 * un organisateur (FK séance), un terrain (FK séance), tous les joueurs, leurs
 * inscriptions (sauf j_absent), leurs cartes (sauf j_nocarte) et la note déjà
 * posée par moi sur j_deja. Voir la MATRICE dans la docstring du fichier.
 */
async function semerMatrice(db: DbDeTest) {
  await db.insert(joueur).values([
    { id: J_ORG, pseudo: "Orga" },
    { id: J_MOI, pseudo: "Moi" },
    { id: "j_cal", pseudo: "Calibré" },
    { id: "j_deja", pseudo: "Déjà noté" },
    { id: "j_encal", pseudo: "En calibration", avatarUrl: "https://ex.test/e.png" },
    { id: "j_nocarte", pseudo: "Sans carte" },
    { id: "j_reev", pseudo: "Réévaluation" },
    { id: "j_absent", pseudo: "Absent" },
  ]);
  await db.insert(terrain).values({ id: "t_1", nom: "Terrain", lat: 16.24, lng: -61.53 });
  await db.insert(seance).values({
    id: SEANCE_ID,
    terrainId: "t_1",
    organisateurJoueurId: J_ORG,
    debut: Date.now() + 7 * JOUR_MS,
  });

  // Présents (inscrits) : tout le monde SAUF j_absent.
  await db.insert(inscription).values(
    [J_MOI, "j_cal", "j_deja", "j_encal", "j_nocarte", "j_reev"].map((joueurId, i) => ({
      id: `i_${i}`,
      seanceId: SEANCE_ID,
      joueurId,
    })),
  );

  // Cartes : j_nocarte n'en a AUCUNE (invariant « sans carte = en calibration »).
  await db.insert(carte).values([
    { joueurId: "j_cal", statut: "calibree" }, // reevaluationDemandee=false (défaut) ⇒ exclu
    { joueurId: "j_deja", statut: "en_calibration" }, // éligible MAIS déjà noté ci-dessous ⇒ exclu
    { joueurId: "j_encal", statut: "en_calibration" }, // ⇒ inclus
    { joueurId: "j_reev", statut: "calibree", reevaluationDemandee: true }, // ⇒ inclus
    { joueurId: "j_absent", statut: "en_calibration" }, // éligible MAIS non inscrit ⇒ exclu
  ]);

  // moi a DÉJÀ noté j_deja pour CETTE séance ⇒ il sort de « à noter ».
  await db
    .insert(note)
    .values({ id: "n_1", seanceId: SEANCE_ID, raterJoueurId: J_MOI, cibleJoueurId: "j_deja", ...AXES });
}

describe("GET /api/notes/a-noter/:seanceId (à noter : exclut soi/calibrés/déjà-notés)", () => {
  it("renvoie exactement les présents encore notables (en calibration / sans carte / en réévaluation)", async () => {
    const db = await creerDbDeTest();
    await semerMatrice(db);
    const app = appAvec(db, authStub({ user: { id: J_MOI } }));

    const res = await app.request(`/api/notes/a-noter/${SEANCE_ID}`);
    expect(res.status).toBe(200);
    const rows = (await res.json()) as Array<{ id: string; pseudo: string; avatarUrl: string | null }>;

    // Cœur du « Fait quand » : l'ensemble renvoyé == les 3 inclus, exactement.
    expect(rows.map((r) => r.id).sort()).toEqual(["j_encal", "j_nocarte", "j_reev"]);

    // EXCLUS prouvés un à un (aucun ne fuit dans la réponse).
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.has(J_MOI)).toBe(false); // soi-même
    expect(ids.has("j_cal")).toBe(false); // calibré
    expect(ids.has("j_deja")).toBe(false); // déjà noté par moi
    expect(ids.has("j_absent")).toBe(false); // non inscrit (pas présent)

    // Projection légère : id + pseudo + avatarUrl (propagé quand présent).
    const encal = rows.find((r) => r.id === "j_encal");
    expect(encal?.pseudo).toBe("En calibration");
    expect(encal?.avatarUrl).toBe("https://ex.test/e.png");
    expect(rows.find((r) => r.id === "j_nocarte")?.avatarUrl).toBeNull();
  });

  it("sans session => 401 (requireJoueur)", async () => {
    const db = await creerDbDeTest();
    await semerMatrice(db);
    const res = await appAvec(db, authStub(null)).request(`/api/notes/a-noter/${SEANCE_ID}`);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });

  it("aucun présent éligible (que moi + un calibré) => [] (liste vide)", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values([
      { id: J_ORG, pseudo: "Orga" },
      { id: J_MOI, pseudo: "Moi" },
      { id: "j_cal", pseudo: "Calibré" },
    ]);
    await db.insert(terrain).values({ id: "t_1", nom: "Terrain", lat: 16.24, lng: -61.53 });
    await db.insert(seance).values({
      id: "s_vide",
      terrainId: "t_1",
      organisateurJoueurId: J_ORG,
      debut: Date.now() + 7 * JOUR_MS,
    });
    // Présents : moi (exclu = soi) + un calibré (exclu = calibré) ⇒ rien à noter.
    await db.insert(inscription).values([
      { id: "i_0", seanceId: "s_vide", joueurId: J_MOI },
      { id: "i_1", seanceId: "s_vide", joueurId: "j_cal" },
    ]);
    await db.insert(carte).values({ joueurId: "j_cal", statut: "calibree" });

    const res = await appAvec(db, authStub({ user: { id: J_MOI } })).request(
      "/api/notes/a-noter/s_vide",
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
});

/**
 * Test d'intégration de `POST /api/notes` (P3.2) : « refuse l'auto-note et les
 * non-présents, upsert, recalcule la carte ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * La logique de route PRÉEXISTAIT (`notes.ts` l.59-90, `db` injectable depuis
 * P3.1) — P3.2 = COUVERTURE des règles + de l'effet du `recomputeCarte` au seuil
 * de calibration. On réutilise le harnais de ce fichier (`appAvec` + `authStub` +
 * `creerDbDeTest`), mais en POST : `posterAvec(db, raterId, corps)` rejoue la
 * requête sous l'identité d'un rater donné (le handler lit `moi = c.var.joueurId`).
 * C'est ce qui permet de simuler PLUSIEURS noteurs distincts sur la même base :
 * un app/auth stub différent par rater, même `db` partagé.
 *
 * INVARIANTS éprouvés ici (le « Fait quand ») :
 *   - une note ne s'auto-adresse pas (400) et exige la présence rater+cible (403) ;
 *   - re-noter = UPSERT : 1 seule ligne `note` par (séance, rater, cible), valeurs
 *     remplacées (prouvé par comptage en base + lecture de la valeur d'axe) ;
 *   - le statut de calibration suit le nombre de raters DISTINCTS (pas de notes) :
 *     bascule `en_calibration` → `calibree` exactement à CALIBRATION_THRESHOLD (3).
 */

const SEANCE_POST = "s_post";

/** Corps `createNoteSchema` valide : 5 axes imbriqués + fairPlay, tous à `v` (1..5). */
function corpsNote(seanceId: string, cibleJoueurId: string, v: number) {
  return {
    seanceId,
    cibleJoueurId,
    axes: { vitesse: v, technique: v, passe: v, defense: v, physique: v },
    fairPlay: v,
  };
}

/** POST une note sous l'identité de `raterId` (auth stub dédié), sur le `db` partagé. */
function posterAvec(db: DbDeTest, raterId: string, corps: unknown) {
  return appAvec(db, authStub({ user: { id: raterId } })).request("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
  });
}

/**
 * Seede une séance notable : organisateur (FK), terrain (FK), séance, puis tous
 * les `joueurs` (raters + cible) et les inscriptions des seuls `presents`. Un id
 * présent dans `joueurs` mais absent de `presents` existe SANS être inscrit
 * (pour tester un non-présent → 403).
 */
async function semerSeancePost(db: DbDeTest, joueurs: string[], presents: string[]) {
  await db.insert(joueur).values([
    { id: J_ORG, pseudo: "Orga" },
    ...joueurs.map((id) => ({ id, pseudo: id })),
  ]);
  await db.insert(terrain).values({ id: "t_1", nom: "Terrain", lat: 16.24, lng: -61.53 });
  await db.insert(seance).values({
    id: SEANCE_POST,
    terrainId: "t_1",
    organisateurJoueurId: J_ORG,
    debut: Date.now() + 7 * JOUR_MS,
  });
  if (presents.length > 0) {
    await db.insert(inscription).values(
      presents.map((joueurId, i) => ({ id: `ip_${i}`, seanceId: SEANCE_POST, joueurId })),
    );
  }
}

/** Lit la carte d'un joueur ; absente ⇒ jette (échec clair : `recomputeCarte` n'a pas tourné). */
async function lireCarte(db: DbDeTest, joueurId: string) {
  const [c] = await db.select().from(carte).where(eq(carte.joueurId, joueurId));
  if (!c) throw new Error(`carte absente pour ${joueurId}`);
  return c;
}

describe("POST /api/notes (auto-note/non-présents refusés, upsert, statut au seuil)", () => {
  it("rater inscrit note une cible inscrite => 201, 1 ligne note, carte recalculée", async () => {
    const db = await creerDbDeTest();
    await semerSeancePost(db, ["r1", "cible"], ["r1", "cible"]);

    const res = await posterAvec(db, "r1", corpsNote(SEANCE_POST, "cible", 4));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });

    // Exactement une note persistée pour la cible.
    const lignes = await db.select().from(note).where(eq(note.cibleJoueurId, "cible"));
    expect(lignes).toHaveLength(1);

    // `recomputeCarte` a tourné : carte créée, axes/global cohérents (axes=4 → to99(4)).
    const c = await lireCarte(db, "cible");
    expect(c.vitesse).toBe(to99(4));
    expect(c.noteGlobale).toBe(to99(4)); // moyenne des 5 axes99 (tous égaux)
    expect(c.nbNotes).toBe(1);
    expect(c.statut).toBe("en_calibration"); // 1 rater < seuil
  });

  it("refuse l'auto-note (cibleJoueurId === moi) => 400, rien en base", async () => {
    const db = await creerDbDeTest();
    await semerSeancePost(db, ["r1"], ["r1"]);

    const res = await posterAvec(db, "r1", corpsNote(SEANCE_POST, "r1", 3));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "On ne se note pas soi-même." });
    expect(await db.select().from(note)).toHaveLength(0);
  });

  it("refuse un rater NON inscrit => 403, rien en base", async () => {
    const db = await creerDbDeTest();
    // cible inscrite, mais r1 absent de la séance.
    await semerSeancePost(db, ["r1", "cible"], ["cible"]);

    const res = await posterAvec(db, "r1", corpsNote(SEANCE_POST, "cible", 3));
    expect(res.status).toBe(403);
    expect(await db.select().from(note)).toHaveLength(0);
  });

  it("refuse une cible NON inscrite => 403, rien en base", async () => {
    const db = await creerDbDeTest();
    // r1 inscrit, mais cible absente de la séance.
    await semerSeancePost(db, ["r1", "cible"], ["r1"]);

    const res = await posterAvec(db, "r1", corpsNote(SEANCE_POST, "cible", 3));
    expect(res.status).toBe(403);
    expect(await db.select().from(note)).toHaveLength(0);
  });

  it("re-note du même rater (même séance/cible) => upsert : 1 ligne, valeurs MAJ, carte = dernière note", async () => {
    const db = await creerDbDeTest();
    await semerSeancePost(db, ["r1", "cible"], ["r1", "cible"]);

    expect((await posterAvec(db, "r1", corpsNote(SEANCE_POST, "cible", 2))).status).toBe(201);
    expect((await posterAvec(db, "r1", corpsNote(SEANCE_POST, "cible", 5))).status).toBe(201);

    // UPSERT : toujours UNE seule ligne pour (séance, rater, cible), valeurs remplacées.
    const lignes = await db
      .select()
      .from(note)
      .where(
        and(
          eq(note.seanceId, SEANCE_POST),
          eq(note.raterJoueurId, "r1"),
          eq(note.cibleJoueurId, "cible"),
        ),
      );
    expect(lignes).toHaveLength(1);
    expect(lignes[0]?.vitesse).toBe(5); // valeur MAJ, pas la première (2)

    // La carte reflète la DERNIÈRE note (99), pas une moyenne ; 1 seul rater distinct.
    const c = await lireCarte(db, "cible");
    expect(c.noteGlobale).toBe(to99(5));
    expect(c.nbNotes).toBe(1);
  });

  it("statut au seuil : 2 raters distincts => en_calibration ; 3ᵉ rater => calibree", async () => {
    const db = await creerDbDeTest();
    await semerSeancePost(db, ["r1", "r2", "r3", "cible"], ["r1", "r2", "r3", "cible"]);

    await posterAvec(db, "r1", corpsNote(SEANCE_POST, "cible", 3));
    await posterAvec(db, "r2", corpsNote(SEANCE_POST, "cible", 3));

    // 2 raters DISTINCTS < seuil (3) ⇒ encore en calibration.
    const apres2 = await lireCarte(db, "cible");
    expect(apres2.nbNotes).toBe(2);
    expect(apres2.statut).toBe("en_calibration");

    // 3ᵉ rater distinct ⇒ atteint le seuil ⇒ bascule calibree.
    await posterAvec(db, "r3", corpsNote(SEANCE_POST, "cible", 3));
    const apres3 = await lireCarte(db, "cible");
    expect(apres3.nbNotes).toBe(3);
    expect(apres3.statut).toBe("calibree");
  });

  it("sans session => 401 (requireJoueur), rien en base", async () => {
    const db = await creerDbDeTest();
    await semerSeancePost(db, ["cible"], ["cible"]);

    const res = await appAvec(db, authStub(null)).request("/api/notes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpsNote(SEANCE_POST, "cible", 3)),
    });
    expect(res.status).toBe(401);
    expect(await db.select().from(note)).toHaveLength(0);
  });

  it("corps invalide (axe hors 1..5) => 400, rien en base", async () => {
    const db = await creerDbDeTest();
    await semerSeancePost(db, ["r1", "cible"], ["r1", "cible"]);

    const corps = corpsNote(SEANCE_POST, "cible", 3);
    corps.axes.vitesse = 6; // au-dessus de RATING_MAX (5)
    const res = await posterAvec(db, "r1", corps);
    expect(res.status).toBe(400);
    expect(await db.select().from(note)).toHaveLength(0);
  });
});
