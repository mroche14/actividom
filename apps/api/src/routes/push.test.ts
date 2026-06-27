import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { push } from "./push.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur, pushSubscription } from "../db/schema.js";
import type { Auth } from "../auth.js";
import type { Env, Variables } from "../types.js";

/**
 * Test des routes Push (P4.1) : exposition de la clé publique VAPID.
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Le Web Push a deux clés asymétriques. La clé **publique** VAPID est
 * l'`applicationServerKey` que le navigateur passe à `pushManager.subscribe`
 * côté front : elle est FAITE pour être servie ouvertement (aucun secret), d'où
 * un endpoint PUBLIC `GET /api/push/public-key` (pas de `requireJoueur`). La clé
 * **privée**, elle, reste un secret Worker (`.dev.vars` en dev,
 * `wrangler secret put` en prod) et n'est JAMAIS exposée par une route.
 *
 * Le 3ᵉ argument de `app.request(path, init, env)` alimente `c.env` : on injecte
 * donc une VALEUR FACTICE (pas de vraie clé dans les tests) et on vérifie que le
 * handler la renvoie telle quelle. P4.2 (POST /subscribe) n'est PAS couvert ici.
 */

const ENV_FACTICE = {
  VAPID_PUBLIC_KEY: "BTEST_pub_key",
  VAPID_PRIVATE_KEY: "test_priv",
} as unknown as Env;

function app() {
  const a = new Hono<{ Bindings: Env; Variables: Variables }>();
  a.route("/api/push", push);
  return a;
}

describe("routes push", () => {
  it("GET /api/push/public-key est public et renvoie la clé publique VAPID de l'env", async () => {
    const res = await app().request("/api/push/public-key", {}, ENV_FACTICE);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { publicKey?: string };
    expect(body.publicKey).toBe("BTEST_pub_key");
  });
});

/**
 * Test d'intégration de `POST /api/push/subscribe` (P4.2) : « stocke
 * endpoint+clés ; une souscription est persistée ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Le navigateur produit une `PushSubscription` (`subscription.toJSON()` →
 * `{ endpoint, keys: { p256dh, auth } }`) qu'on persiste pour pouvoir lui
 * pousser des notifications (envoi = P4.4). La route est AUTHENTIFIÉE
 * (`requireJoueur`) : on rattache la souscription au joueur courant (`joueurId`).
 *
 * INVARIANT clé (le « Fait quand ») : l'`endpoint` identifie un canal de push
 * unique côté navigateur. La table n'a PAS de contrainte unique dessus (le même
 * abonnement peut donc être re-POSTé : rotation des clés, re-souscription, ou
 * changement d'appareil). On garantit donc l'idempotence DANS LE HANDLER :
 * re-POSTer un endpoint connu met à jour ses clés + son `joueurId` au lieu de
 * dupliquer la ligne. On exerce la vraie route via un mini-app Hono qui injecte
 * `db` (= `creerDbDeTest()`) + une `auth` stub (le joueur courant), patron repris
 * de notes.test.ts.
 */

/** Auth stub minimale : seule `api.getSession` est lue par `requireJoueur`. */
function authStub(session: { user: { id: string } } | null): Auth {
  return {
    api: { getSession: async () => session },
  } as unknown as Auth;
}

type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/** Mini-app qui injecte `db` + `auth` (comme le middleware racine d'index.ts), puis monte push. */
function appAvec(db: DbDeTest, auth: Auth) {
  const a = new Hono<{ Bindings: Env; Variables: Variables }>();
  a.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    await next();
  });
  a.route("/api/push", push);
  return a;
}

const J_1 = "j_1";

/** POST /subscribe sous l'identité de `joueurId` (auth stub dédié), sur le `db` partagé. */
function souscrireAvec(db: DbDeTest, joueurId: string | null, corps: unknown) {
  return appAvec(
    db,
    authStub(joueurId ? { user: { id: joueurId } } : null),
  ).request("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corps),
  });
}

const ABO = {
  endpoint: "https://push.example/abc",
  keys: { p256dh: "BPk...", auth: "Ath..." },
};

describe("POST /api/push/subscribe (persiste l'abonnement, idempotent par endpoint)", () => {
  it("persiste une souscription rattachée au joueur courant => 201, 1 ligne, champs corrects", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Un" }); // FK joueurId

    const res = await souscrireAvec(db, J_1, ABO);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ok: true });

    // Cœur du « Fait quand » : exactement 1 ligne, endpoint + clés + joueurId corrects.
    const lignes = await db.select().from(pushSubscription);
    expect(lignes).toHaveLength(1);
    expect(lignes[0]?.joueurId).toBe(J_1);
    expect(lignes[0]?.endpoint).toBe(ABO.endpoint);
    expect(lignes[0]?.p256dh).toBe(ABO.keys.p256dh);
    expect(lignes[0]?.auth).toBe(ABO.keys.auth);
  });

  it("re-POST du même endpoint (clés changées) => idempotent : toujours 1 ligne, clés MAJ", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Un" });

    expect((await souscrireAvec(db, J_1, ABO)).status).toBe(201);
    // Même endpoint, nouvelles clés (rotation).
    const nouvelAbo = { endpoint: ABO.endpoint, keys: { p256dh: "BNew...", auth: "Anew..." } };
    expect((await souscrireAvec(db, J_1, nouvelAbo)).status).toBe(201);

    const lignes = await db
      .select()
      .from(pushSubscription)
      .where(eq(pushSubscription.endpoint, ABO.endpoint));
    expect(lignes).toHaveLength(1); // pas de doublon malgré l'absence de contrainte unique
    expect(lignes[0]?.p256dh).toBe("BNew..."); // clés mises à jour
    expect(lignes[0]?.auth).toBe("Anew...");
  });

  it("corps invalide (endpoint non-URL) => 400, rien en base", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Un" });

    const res = await souscrireAvec(db, J_1, { endpoint: "pas-une-url", keys: ABO.keys });
    expect(res.status).toBe(400);
    expect(await db.select().from(pushSubscription)).toHaveLength(0);
  });

  it("corps invalide (keys manquant) => 400, rien en base", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Un" });

    const res = await souscrireAvec(db, J_1, { endpoint: ABO.endpoint });
    expect(res.status).toBe(400);
    expect(await db.select().from(pushSubscription)).toHaveLength(0);
  });

  it("sans session => 401 (requireJoueur), rien en base", async () => {
    const db = await creerDbDeTest();
    await db.insert(joueur).values({ id: J_1, pseudo: "Un" });

    const res = await souscrireAvec(db, null, ABO);
    expect(res.status).toBe(401);
    expect(await db.select().from(pushSubscription)).toHaveLength(0);
  });
});
