import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { seances } from "./seances.js";
import { creerDbDeTest } from "../test/db.js";
import {
  joueur,
  terrain,
  seance,
  inscription,
  alerte,
  pushSubscription,
} from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";
import type { PushSender } from "../lib/notifications.js";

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

  it("GET enrichit chaque séance du compte d'inscrits (jauge de la liste)", async () => {
    // POURQUOI (P6.2) : la liste front affiche une jauge `inscrits / idéal`. On
    // enrichit donc `GET /api/seances` d'un `inscrits: <number>` par séance, via
    // UNE agrégation (pas de N+1). Ici : une séance à 2 inscrits ⇒ `inscrits===2`,
    // une séance sans inscrit ⇒ `inscrits===0` (défaut au mappage). Additif : on
    // continue d'asserter la présence de `seance`/`terrain`.
    const db = await creerDbDeTest();
    const terrainId = await semer(db, TERRAIN_PROCHE);
    await db.insert(joueur).values([
      { id: "j_x", pseudo: "X" },
      { id: "j_y", pseudo: "Y" },
    ]);
    await db.insert(seance).values([
      { id: "s_deux", terrainId, organisateurJoueurId: J_ORG, debut: Date.now() + 7 * JOUR_MS },
      { id: "s_zero", terrainId, organisateurJoueurId: J_ORG, debut: Date.now() + 7 * JOUR_MS },
    ]);
    await db.insert(inscription).values([
      { id: "i_x", seanceId: "s_deux", joueurId: "j_x" },
      { id: "i_y", seanceId: "s_deux", joueurId: "j_y" },
    ]);
    const app = appAvec(db, authStub(null)); // GET public

    const res = await app.request("/api/seances");
    expect(res.status).toBe(200);
    const rows = (await res.json()) as Array<{
      seance: { id: string };
      terrain: { id: string };
      inscrits: number;
    }>;
    const parId = new Map(rows.map((r) => [r.seance.id, r.inscrits]));
    expect(parId.get("s_deux")).toBe(2);
    expect(parId.get("s_zero")).toBe(0);
    // Additif : `seance`/`terrain` restent présents (rétro-compatibilité).
    const deux = rows.find((r) => r.seance.id === "s_deux")!;
    expect(deux.terrain.id).toBe(terrainId);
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

/**
 * Lecture séance détaillée (P2.4) : `GET /api/seances/:id`.
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Contrairement à P2.1→P2.3 (où la logique de route PRÉEXISTAIT et P2.x = simple
 * couverture), l'endpoint de détail N'EXISTAIT PAS : P2.4 l'IMPLÉMENTE — vrai TDD
 * (ce describe a tourné ROUGE avant le handler : sans route `GET /:id`, Hono
 * renvoie son 404 par défaut, donc le cas nominal échoue sur 200 et le 404 échoue
 * sur le corps `{ error: "Séance introuvable" }`). La forme de réponse est FIGÉE
 * par l'orchestrateur : `{ seance, terrain, inscrits, jauge }`.
 *
 * La `jauge` est DÉRIVÉE (jamais stockée) : `{ inscrits: inscrits.length, ideal:
 * seance.joueurIdeal }` — cohérent avec « la jauge oriente, ne bloque pas » (P2.3).
 * `inscrits` = jointure `inscription ⋈ joueur` (sur `joueurId`), filtrée par
 * `seanceId`, ne renvoyant QUE `{ id, pseudo, avatarUrl }` (pas les cartes/notes,
 * hors-scope P3). Public (pas de `requireJoueur`, comme les autres GET).
 *
 * Couverture (= « Fait quand » : l'endpoint renvoie inscrits + `joueurIdeal`) :
 *   - Nominal : 200 ; `inscrits` contient les joueurs inscrits (id+pseudo, et
 *     `avatarUrl` quand présent), `seance.joueurIdeal === 10`, `jauge.inscrits ===
 *     <nb seedé>`, `jauge.ideal === 10`, `terrain.id === <terrainId>` ;
 *   - 404 : id inconnu ⇒ corps `{ error: "Séance introuvable" }` ;
 *   - Bonus : séance sans inscrit ⇒ `inscrits: []`, `jauge.inscrits: 0` (la jauge
 *     reste lisible même vide, et `ideal` peut être `null`).
 *
 * On insère la `seance` + les `inscription` DIRECTEMENT via le drizzle de test
 * (et NON via les endpoints POST) : aucune inscription d'office parasite, donc le
 * comptage de la jauge est NON ambigu (pattern « seed direct » repris de P2.3).
 */
describe("GET /:id (détail séance : terrain + inscrits + jauge)", () => {
  type DetailSeance = {
    seance: { id: string; terrainId: string; joueurIdeal: number | null };
    terrain: { id: string; nom: string };
    inscrits: Array<{ id: string; pseudo: string; avatarUrl: string | null }>;
    jauge: { inscrits: number; ideal: number | null };
  };

  const SEANCE_ID = "s_detail";
  const J_A = "j_a";
  const J_B = "j_b";

  /**
   * Seede J_ORG + terrain t_1 (via `semer`), deux joueurs inscrits (j_a avec
   * avatar, j_b sans), une séance future `joueurIdeal:10`, puis inscrit j_a et
   * j_b directement. Renvoie l'id de terrain pour l'assertion `terrain.id`.
   */
  async function semerDetail(db: DbDeTest) {
    const terrainId = await semer(db, TERRAIN_PROCHE); // J_ORG + terrain t_1
    await db.insert(joueur).values([
      { id: J_A, pseudo: "Alice", avatarUrl: "https://ex.test/a.png" },
      { id: J_B, pseudo: "Bob" },
    ]);
    await db.insert(seance).values({
      id: SEANCE_ID,
      terrainId,
      organisateurJoueurId: J_ORG,
      debut: Date.now() + 7 * JOUR_MS,
      joueurIdeal: 10, // jauge indicative
    });
    await db.insert(inscription).values([
      { id: "i_a", seanceId: SEANCE_ID, joueurId: J_A },
      { id: "i_b", seanceId: SEANCE_ID, joueurId: J_B },
    ]);
    return terrainId;
  }

  it("renvoie terrain + inscrits + jauge (200) — cœur du « Fait quand »", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semerDetail(db);
    const app = appAvec(db, authStub(null)); // GET public

    const res = await app.request(`/api/seances/${SEANCE_ID}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as DetailSeance;

    // joueurIdeal renvoyé tel quel sur la séance.
    expect(body.seance.id).toBe(SEANCE_ID);
    expect(body.seance.joueurIdeal).toBe(10);
    // Terrain de la séance via la jointure.
    expect(body.terrain.id).toBe(terrainId);
    // Inscrits = j_a + j_b (id + pseudo), avatarUrl propagé quand présent.
    expect(body.inscrits.map((i) => i.id).sort()).toEqual([J_A, J_B]);
    const alice = body.inscrits.find((i) => i.id === J_A);
    expect(alice?.pseudo).toBe("Alice");
    expect(alice?.avatarUrl).toBe("https://ex.test/a.png");
    expect(body.inscrits.find((i) => i.id === J_B)?.avatarUrl).toBeNull();
    // Jauge dérivée : 2 inscrits / idéal 10.
    expect(body.jauge).toEqual({ inscrits: 2, ideal: 10 });
  });

  it("id inconnu => 404 { error: 'Séance introuvable' }", async () => {
    const db = await creerDbDeTest();
    await semerDetail(db);
    const res = await app404(db);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Séance introuvable" });
  });

  it("séance sans inscrit => inscrits: [] et jauge.inscrits: 0", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semer(db, TERRAIN_PROCHE); // J_ORG + terrain, AUCUN inscrit
    await db.insert(seance).values({
      id: "s_vide",
      terrainId,
      organisateurJoueurId: J_ORG,
      debut: Date.now() + 7 * JOUR_MS,
      // joueurIdeal omis => null
    });
    const app = appAvec(db, authStub(null));

    const res = await app.request("/api/seances/s_vide");
    expect(res.status).toBe(200);
    const body = (await res.json()) as DetailSeance;
    expect(body.inscrits).toEqual([]);
    expect(body.jauge).toEqual({ inscrits: 0, ideal: null });
  });

  /** Requête sur un id absent (la base reste seedée pour prouver que c'est l'id, pas la base, qui manque). */
  function app404(db: DbDeTest) {
    return appAvec(db, authStub(null)).request("/api/seances/inconnu");
  }
});

/**
 * Matching des Alertes + push à la création de séance (P4.4) — cœur du « Fait
 * quand » : « création d'une séance dans une zone d'alerte déclenche un envoi
 * (mocké) ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * À la création (`POST /api/seances`), le handler doit trouver les Alertes
 * couvrant le terrain (rayon haversine OU commune, cf. `alerteCouvre`) et pousser
 * une notif Web à chaque abonné concerné — SANS jamais faire échouer la création
 * (201 garanti, envoi best-effort). L'envoi réel (`creerWebPushSender(env)`) est une
 * frontière réseau : on l'INJECTE (`PushSender`) et on le MOCKE ici, exactement
 * comme `auth`/`db`. Le mini-app de test pose donc un 3ᵉ seam `pushSender` dans le
 * contexte avant `.route`, et le mock enregistre `(sub, payload)`.
 *
 * On distingue le destinataire (`j_alert`, abonné dont l'alerte couvre le terrain)
 * de l'organisateur (`j_org`) : un organisateur n'est JAMAIS notifié de sa propre
 * séance, même s'il a une alerte couvrante (on filtre `alerte.joueurId ===
 * seance.organisateurJoueurId`).
 *
 * Couverture : (1) match rayon ⇒ mock appelé 1× avec la sub de `j_alert`, payload
 * contenant `seanceId` ; (2) hors zone (rayon ET commune ne matchent pas) ⇒ mock
 * non appelé ; (3) match commune ⇒ mock appelé ; (4) organisateur exclu ⇒ même
 * avec une alerte couvrante côté `j_org`, il n'est pas notifié.
 */
describe("POST /api/seances : matching alertes + push (P4.4)", () => {
  const J_ALERT = "j_alert";

  // Terrain cible : sur le point de référence, commune renseignée.
  const COORD_TERRAIN = { lat: 16.24, lng: -61.53 };
  const COMMUNE_TERRAIN = "Le Gosier";
  // Centre d'alerte « loin » (~100 km) pour les cas hors zone.
  const CENTRE_LOIN = { lat: 16.0, lng: -62.5 };

  /** Mock `PushSender` qui mémorise chaque `(sub, payload)`. */
  function mockSender() {
    const appels: Array<{
      sub: { endpoint: string; p256dh: string; auth: string };
      payload: string;
    }> = [];
    const sender: PushSender = async (sub, payload) => {
      appels.push({ sub, payload });
    };
    return { sender, appels };
  }

  /** Mini-app qui injecte db + auth + un `pushSender` mocké, puis monte les routes. */
  function appAvecSender(db: DbDeTest, auth: Auth, sender: PushSender) {
    const app = new Hono<{ Bindings: Env; Variables: Variables }>();
    app.use("*", async (c, next) => {
      c.set("db", db);
      c.set("auth", auth);
      c.set("pushSender", sender);
      await next();
    });
    app.route("/api/seances", seances);
    return app;
  }

  /**
   * Seede l'organisateur `j_org` + le terrain cible (coords + commune `Le
   * Gosier`). Renvoie l'id de terrain.
   */
  async function semerCible(db: DbDeTest) {
    await db.insert(joueur).values({ id: J_ORG, pseudo: "Orga" }).onConflictDoNothing();
    await db.insert(terrain).values({
      id: "t_cible",
      nom: "Terrain cible",
      lat: COORD_TERRAIN.lat,
      lng: COORD_TERRAIN.lng,
      commune: COMMUNE_TERRAIN,
    });
    return "t_cible";
  }

  /** Seede un joueur + son alerte + sa subscription push (1 device). */
  async function semerAbonne(
    db: DbDeTest,
    joueurId: string,
    alerteId: string,
    champsAlerte: {
      centreLat?: number | null;
      centreLng?: number | null;
      rayonKm?: number | null;
      communes?: string | null;
    },
  ) {
    await db.insert(joueur).values({ id: joueurId, pseudo: joueurId }).onConflictDoNothing();
    await db.insert(alerte).values({
      id: alerteId,
      joueurId,
      centreLat: champsAlerte.centreLat ?? null,
      centreLng: champsAlerte.centreLng ?? null,
      rayonKm: champsAlerte.rayonKm ?? null,
      communes: champsAlerte.communes ?? null,
    });
    await db.insert(pushSubscription).values({
      id: `sub_${joueurId}`,
      joueurId,
      endpoint: `https://push.example/${joueurId}`,
      p256dh: `p256dh_${joueurId}`,
      auth: `auth_${joueurId}`,
    });
  }

  const creerSeance = (
    app: ReturnType<typeof appAvecSender>,
    terrainId: string,
  ) => app.request("/api/seances", postJson({ terrainId, debut: futur(), joueurIdeal: 10 }));

  it("match rayon : crée la séance (201) ET notifie l'abonné couvert 1× (payload avec seanceId)", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semerCible(db);
    // Alerte de j_alert centrée sur le terrain, rayon 10 km ⇒ couvre.
    await semerAbonne(db, J_ALERT, "a_rayon", {
      centreLat: COORD_TERRAIN.lat,
      centreLng: COORD_TERRAIN.lng,
      rayonKm: 10,
    });
    const { sender, appels } = mockSender();
    const app = appAvecSender(db, authStub({ user: { id: J_ORG } }), sender);

    const res = await creerSeance(app, terrainId);
    expect(res.status).toBe(201);
    const cree = (await res.json()) as { id: string };

    // Le mock a été appelé EXACTEMENT 1× avec la subscription de j_alert.
    expect(appels).toHaveLength(1);
    expect(appels[0]!.sub.endpoint).toBe(`https://push.example/${J_ALERT}`);
    // Le payload référence la séance créée.
    const payload = JSON.parse(appels[0]!.payload) as { seanceId: string; terrainId: string };
    expect(payload.seanceId).toBe(cree.id);
    expect(payload.terrainId).toBe(terrainId);
  });

  it("hors zone : alerte loin (rayon) et commune absente ⇒ 201 mais mock NON appelé", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semerCible(db);
    // Alerte centrée à ~100 km, rayon 10 ⇒ ne couvre pas ; communes vide.
    await semerAbonne(db, J_ALERT, "a_loin", {
      centreLat: CENTRE_LOIN.lat,
      centreLng: CENTRE_LOIN.lng,
      rayonKm: 10,
      communes: JSON.stringify(["Baie-Mahault"]), // ≠ Le Gosier
    });
    const { sender, appels } = mockSender();
    const app = appAvecSender(db, authStub({ user: { id: J_ORG } }), sender);

    const res = await creerSeance(app, terrainId);
    expect(res.status).toBe(201);
    expect(appels).toHaveLength(0);
  });

  it("match commune : alerte sans rayon mais commune du terrain listée ⇒ mock appelé 1×", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semerCible(db);
    await semerAbonne(db, J_ALERT, "a_commune", {
      communes: JSON.stringify([COMMUNE_TERRAIN]),
    });
    const { sender, appels } = mockSender();
    const app = appAvecSender(db, authStub({ user: { id: J_ORG } }), sender);

    const res = await creerSeance(app, terrainId);
    expect(res.status).toBe(201);
    expect(appels).toHaveLength(1);
    expect(appels[0]!.sub.endpoint).toBe(`https://push.example/${J_ALERT}`);
  });

  it("organisateur exclu : j_org a lui-même une alerte couvrante ⇒ il n'est PAS notifié", async () => {
    const db = await creerDbDeTest();
    const terrainId = await semerCible(db);
    // j_org possède une alerte couvrant son propre terrain + une subscription.
    await db.insert(alerte).values({
      id: "a_org",
      joueurId: J_ORG,
      centreLat: COORD_TERRAIN.lat,
      centreLng: COORD_TERRAIN.lng,
      rayonKm: 10,
      communes: null,
    });
    await db.insert(pushSubscription).values({
      id: "sub_org",
      joueurId: J_ORG,
      endpoint: `https://push.example/${J_ORG}`,
      p256dh: "p256dh_org",
      auth: "auth_org",
    });
    // …et j_alert aussi (pour prouver qu'on notifie BIEN les autres, pas l'orga).
    await semerAbonne(db, J_ALERT, "a_rayon", {
      centreLat: COORD_TERRAIN.lat,
      centreLng: COORD_TERRAIN.lng,
      rayonKm: 10,
    });
    const { sender, appels } = mockSender();
    const app = appAvecSender(db, authStub({ user: { id: J_ORG } }), sender);

    const res = await creerSeance(app, terrainId);
    expect(res.status).toBe(201);
    // Un seul envoi : j_alert. JAMAIS j_org (sa propre séance).
    expect(appels).toHaveLength(1);
    expect(appels.map((a) => a.sub.endpoint)).toEqual([`https://push.example/${J_ALERT}`]);
  });
});
