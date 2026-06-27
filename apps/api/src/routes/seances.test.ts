import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { seances } from "./seances.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur, terrain, seance, inscription } from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";

/** Type de la base de test (libsql in-memory) — assignable à `Variables.db`. */
type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/**
 * Test d'intégration des routes Séance (P2.2) : « création (organisateur inscrit
 * d'office) + filtre distance ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Comme pour les terrains (P2.1), la logique des routes préexistait — P2.2 =
 * TESTABILITÉ + couverture du « Fait quand ». En prod le handler appelle
 * `getDb(c.env)` (binding D1 `env.DB`), absent sous Vitest. On a donc rendu la
 * base INJECTABLE (`c.get("db") ?? getDb(c.env)`), comme l'auth. On monte ici un
 * mini-app Hono qui injecte `db` (= `creerDbDeTest()`, vraie SQLite in-memory) +
 * une `auth` stub, puis on exerce les routes via `app.request(...)`.
 *
 * Dates RELATIVES à `Date.now()` (jamais en dur) : les séances « à venir » se
 * définissent par rapport à l'instant du test, donc le test ne pourrit pas avec
 * le temps. Le filtre haversine s'exécute en JS (hors-SQL) après le `innerJoin`.
 *
 * Couverture (= « Fait quand » du backlog) :
 *   - POST valide authentifié => 201 + `organisateurJoueurId` = joueur ET une
 *     `inscription` existe pour (séance, organisateur) — inscrit d'office ;
 *   - GET => ne renvoie QUE les séances à venir (exclut une séance passée) ;
 *   - GET ?lat&lng&km => ne renvoie QUE la séance du terrain dans le rayon
 *     (proche inclus, loin exclu) ; un `km` large les renvoie toutes ;
 *   - POST invalide (zod) => 400 ; POST sans session => 401 (`requireJoueur`).
 *
 * L'inscription idempotente `POST /:id/inscription` est couverte plus bas dans
 * son propre `describe` (P2.3) : double POST sans doublon + jauge non bloquante.
 */

/** Auth stub minimale : seule `api.getSession` est utilisée par `requireJoueur`. */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: { getSession: async () => session },
  } as unknown as Auth;
}

/** Mini-app qui injecte `db` + `auth` (comme le middleware racine d'index.ts), puis monte les routes séance. */
function appAvec(db: DbDeTest, auth: Auth) {
  const app = new Hono<{ Bindings: Env; Variables: Variables }>();
  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    await next();
  });
  app.route("/api/seances", seances);
  return app;
}

function postJson(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

// Coordonnées de référence (Guadeloupe) : un point d'interrogation et deux
// terrains, l'un dessus (proche), l'autre à plus de 100 km (loin).
const POINT = { lat: 16.24, lng: -61.53 }; // Pointe-à-Pitre / Le Gosier
const TERRAIN_PROCHE = { lat: 16.24, lng: -61.53 }; // sur le point => distance ~0
const TERRAIN_LOIN = { lat: 16.0, lng: -62.5 }; // ~100 km à l'ouest

const J_ORG = "j_org";

const JOUR_MS = 86_400_000;
const futur = () => new Date(Date.now() + 7 * JOUR_MS).toISOString();
const passe = () => new Date(Date.now() - 7 * JOUR_MS).toISOString();

/** Insère le joueur organisateur (FK organisateur/inscription) + un terrain. */
async function semer(db: DbDeTest, coord: { lat: number; lng: number }, id = "t_1") {
  await db.insert(joueur).values({ id: J_ORG, pseudo: "Orga" }).onConflictDoNothing();
  await db
    .insert(terrain)
    .values({ id, nom: `Terrain ${id}`, lat: coord.lat, lng: coord.lng });
  return id;
}

describe("routes séances", () => {
  it("POST authentifié crée une séance future et inscrit l'organisateur d'office (201)", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semer(db, TERRAIN_PROCHE);
    const app = appAvec(db, authStub({ user: { id: J_ORG } }));

    const res = await app.request(
      "/api/seances",
      postJson({ terrainId, debut: futur(), joueurIdeal: 10 }),
    );
    expect(res.status).toBe(201);
    const cree = (await res.json()) as Record<string, unknown>;
    expect(cree.organisateurJoueurId).toBe(J_ORG);
    expect(cree.terrainId).toBe(terrainId);

    // Cœur du « Fait quand » : l'organisateur est inscrit d'office.
    const inscrits = await db
      .select()
      .from(inscription)
      .where(
        and(
          eq(inscription.seanceId, cree.id as string),
          eq(inscription.joueurId, J_ORG),
        ),
      );
    expect(inscrits).toHaveLength(1);
  });

  it("GET ne renvoie que les séances à venir (exclut une séance passée)", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semer(db, TERRAIN_PROCHE);
    await db.insert(seance).values([
      { id: "s_futur", terrainId, organisateurJoueurId: J_ORG, debut: Date.now() + 7 * JOUR_MS },
      { id: "s_passe", terrainId, organisateurJoueurId: J_ORG, debut: Date.now() - 7 * JOUR_MS },
    ]);
    const app = appAvec(db, authStub(null)); // GET est public

    const res = await app.request("/api/seances");
    expect(res.status).toBe(200);
    const rows = (await res.json()) as Array<{ seance: { id: string } }>;
    const ids = rows.map((r) => r.seance.id);
    expect(ids).toEqual(["s_futur"]);
  });

  it("GET ?lat&lng&km filtre par distance (proche inclus, loin exclu) ; km large => tout", async () => {
    const db = await creerDbDeTest();
    await semer(db, TERRAIN_PROCHE, "t_proche");
    await db.insert(terrain).values({ id: "t_loin", nom: "Terrain loin", lat: TERRAIN_LOIN.lat, lng: TERRAIN_LOIN.lng });
    await db.insert(seance).values([
      { id: "s_proche", terrainId: "t_proche", organisateurJoueurId: J_ORG, debut: Date.now() + 7 * JOUR_MS },
      { id: "s_loin", terrainId: "t_loin", organisateurJoueurId: J_ORG, debut: Date.now() + 7 * JOUR_MS },
    ]);
    const app = appAvec(db, authStub(null));

    // Rayon serré (10 km) => seule la séance du terrain proche.
    const res = await app.request(`/api/seances?lat=${POINT.lat}&lng=${POINT.lng}&km=10`);
    expect(res.status).toBe(200);
    const proche = (await res.json()) as Array<{ seance: { id: string } }>;
    expect(proche.map((r) => r.seance.id)).toEqual(["s_proche"]);

    // Rayon large (200 km) => les deux séances.
    const resLarge = await app.request(`/api/seances?lat=${POINT.lat}&lng=${POINT.lng}&km=200`);
    const toutes = (await resLarge.json()) as Array<{ seance: { id: string } }>;
    expect(toutes.map((r) => r.seance.id).sort()).toEqual(["s_loin", "s_proche"]);
  });

  it("POST invalide (debut non-ISO) => 400 avec error zod", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semer(db, TERRAIN_PROCHE);
    const app = appAvec(db, authStub({ user: { id: J_ORG } }));
    const res = await app.request("/api/seances", postJson({ terrainId, debut: "demain" }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: unknown };
    expect(body.error).toBeTruthy();
  });

  it("POST sans session => 401 (requireJoueur)", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semer(db, TERRAIN_PROCHE);
    const app = appAvec(db, authStub(null));
    const res = await app.request("/api/seances", postJson({ terrainId, debut: futur() }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });
});

/**
 * Inscription idempotente (P2.3) : `POST /api/seances/:id/inscription`.
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Comme P2.1/P2.2, la logique du handler préexistait (`seances.ts` l.64-84) — P2.3
 * = COUVERTURE du « Fait quand » : « double inscription ne crée pas de doublon ».
 * Le handler garantit l'idempotence de DEUX façons complémentaires : (1) il cherche
 * d'abord une `inscription (séance, joueur)` et, si elle existe, renvoie 200
 * `{ok:true, deja:true}` sans réinsérer ; (2) la table porte `unique(seanceId,
 * joueurId)` (garde-fou en base). On prouve l'idempotence aux DEUX niveaux : HTTP
 * (201 puis 200 `deja:true`) ET base (exactement 1 ligne après 2 POST).
 *
 * On insère la `seance` DIRECTEMENT via le drizzle de test (et NON via
 * `POST /api/seances`) : ainsi AUCUNE inscription d'office n'existe au départ, donc
 * les assertions de comptage sont NON ambiguës (1 ligne = celle qu'on a créée).
 *
 * « Jauge jamais bloquante » : `seance.joueurIdeal` est INDICATIF. On le fixe
 * volontairement à 1 puis on inscrit un 2ᵉ joueur : la séance est « pleine » au
 * sens de la jauge, mais l'inscription réussit quand même (201) — aucune capacité
 * n'est opposée. Le handler ne lit même jamais `joueurIdeal`.
 */
describe("POST /:id/inscription (idempotent, jauge non bloquante)", () => {
  const SEANCE_ID = "s_insc";
  const J_1 = "j_1";
  const J_2 = "j_2";

  const inscrire = (app: ReturnType<typeof appAvec>) =>
    app.request(`/api/seances/${SEANCE_ID}/inscription`, { method: "POST" });

  /**
   * Seede 2 joueurs (j_1, j_2) + un terrain + une séance future SANS aucune
   * inscription. `joueurIdeal:1` rend la jauge « pleine » dès le 1ᵉʳ inscrit, pour
   * démontrer qu'elle ne bloque jamais le suivant. Organisateur = J_ORG (FK), non
   * inscrit (insertion directe ≠ endpoint POST), donc le compteur reste limpide.
   */
  async function semerSeance(db: DbDeTest) {
    const terrainId = await semer(db, TERRAIN_PROCHE); // seede J_ORG + terrain t_1
    await db.insert(joueur).values([
      { id: J_1, pseudo: "Joueur 1" },
      { id: J_2, pseudo: "Joueur 2" },
    ]);
    await db.insert(seance).values({
      id: SEANCE_ID,
      terrainId,
      organisateurJoueurId: J_ORG,
      debut: Date.now() + 7 * JOUR_MS,
      joueurIdeal: 1, // jauge volontairement « pleine » dès 1 inscrit
    });
  }

  it("double inscription du même joueur => 201 puis 200 {deja:true}, et 1 SEULE ligne en base", async () => {
    const db = await creerDbDeTest();
    await semerSeance(db);
    const app = appAvec(db, authStub({ user: { id: J_1 } }));

    const r1 = await inscrire(app);
    expect(r1.status).toBe(201);
    expect(await r1.json()).toEqual({ ok: true });

    const r2 = await inscrire(app); // 2ᵉ POST identique
    expect(r2.status).toBe(200);
    expect(await r2.json()).toEqual({ ok: true, deja: true });

    // Cœur du « Fait quand » : aucun doublon malgré 2 POST.
    const lignes = await db
      .select()
      .from(inscription)
      .where(and(eq(inscription.seanceId, SEANCE_ID), eq(inscription.joueurId, J_1)));
    expect(lignes).toHaveLength(1);
  });

  it("jauge non bloquante : un 2ᵉ joueur s'inscrit (201) => 2 inscriptions distinctes", async () => {
    const db = await creerDbDeTest();
    await semerSeance(db); // joueurIdeal=1 : la séance est « pleine » dès j_1
    await inscrire(appAvec(db, authStub({ user: { id: J_1 } }))); // 1er inscrit

    // j_2 s'inscrit malgré la jauge atteinte : jamais refusé.
    const res = await inscrire(appAvec(db, authStub({ user: { id: J_2 } })));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });

    const total = await db.select().from(inscription).where(eq(inscription.seanceId, SEANCE_ID));
    expect(total).toHaveLength(2);
    expect(total.map((l) => l.joueurId).sort()).toEqual([J_1, J_2]);
  });

  it("POST sans session => 401 (requireJoueur)", async () => {
    const db = await creerDbDeTest();
    await semerSeance(db);
    const res = await inscrire(appAvec(db, authStub(null)));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Non authentifié" });
  });
});
