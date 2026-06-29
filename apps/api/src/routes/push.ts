import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { createPushSubscriptionSchema } from "@actividom/shared";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import type { Env, Variables } from "../types.js";

export const push = new Hono<{ Bindings: Env; Variables: Variables }>();

// PUBLIC à dessein : la clé publique VAPID est l'`applicationServerKey` que le
// front passe à `pushManager.subscribe`. Elle n'est pas un secret (≠ la clé
// privée, gardée en secret Worker) — pas de `requireJoueur` ici.
push.get("/public-key", (c) => c.json({ publicKey: c.env.VAPID_PUBLIC_KEY }));

/**
 * Enregistre l'abonnement Web Push du joueur courant (corps = forme standard
 * d'une `PushSubscription` du navigateur : `{ endpoint, keys: { p256dh, auth } }`).
 *
 * Idempotence PAR ENDPOINT : l'`endpoint` identifie le canal de push côté
 * navigateur, mais la table n'a PAS de contrainte unique dessus (un même
 * endpoint peut être re-POSTé : rotation de clés, re-souscription, changement
 * d'appareil). On l'assure donc ici — si l'endpoint existe déjà, on met à jour
 * ses clés et son `joueurId` au lieu de dupliquer la ligne. L'envoi/matching
 * (P4.4) et les alertes (P4.3) sont hors de ce handler.
 */
push.post("/subscribe", requireJoueur, async (c) => {
  const parsed = createPushSubscriptionSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { endpoint, keys } = parsed.data;
  const moi = c.var.joueurId!;
  const db = c.get("db") ?? getDb(c.env);

  const [existant] = await db
    .select({ id: schema.pushSubscription.id })
    .from(schema.pushSubscription)
    .where(eq(schema.pushSubscription.endpoint, endpoint));

  if (existant) {
    await db
      .update(schema.pushSubscription)
      .set({ joueurId: moi, p256dh: keys.p256dh, auth: keys.auth })
      .where(eq(schema.pushSubscription.id, existant.id));
    return c.json({ ok: true, deja: true }, 201);
  }

  await db.insert(schema.pushSubscription).values({
    id: crypto.randomUUID(),
    joueurId: moi,
    endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
  });
  return c.json({ ok: true }, 201);
});
