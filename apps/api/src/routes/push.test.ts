import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { push } from "./push.js";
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
