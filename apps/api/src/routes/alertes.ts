import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { createAlerteSchema, rayonKmFromMinutes } from "@actividom/shared";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import type { Env, Variables } from "../types.js";

export const alertes = new Hono<{ Bindings: Env; Variables: Variables }>();

alertes.get("/", requireJoueur, async (c) => {
  const db = c.get("db") ?? getDb(c.env);
  return c.json(
    await db
      .select()
      .from(schema.alerte)
      .where(eq(schema.alerte.joueurId, c.var.joueurId!)),
  );
});

alertes.post("/", requireJoueur, async (c) => {
  const parsed = createAlerteSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { libelle, centre, rayonMinutes, rayonKm, communes } = parsed.data;

  // « X minutes » → rayon km (proxy gratuit, CONTEXT.md › Rayon de trajet).
  const rayon = rayonKm ?? (rayonMinutes ? rayonKmFromMinutes(rayonMinutes) : null);

  const db = c.get("db") ?? getDb(c.env);
  const row = {
    id: crypto.randomUUID(),
    joueurId: c.var.joueurId!,
    libelle: libelle ?? null,
    centreLat: centre?.lat ?? null,
    centreLng: centre?.lng ?? null,
    rayonKm: rayon,
    communes: communes && communes.length > 0 ? JSON.stringify(communes) : null,
  };
  await db.insert(schema.alerte).values(row);
  return c.json(row, 201);
});

alertes.delete("/:id", requireJoueur, async (c) => {
  const db = c.get("db") ?? getDb(c.env);
  // Suppression OWNER-ONLY : le filtre `joueurId` au cœur du WHERE garantit qu'on
  // ne peut effacer QUE sa propre alerte. `returning` ⇒ 0 ligne ⇒ inexistante OU
  // pas à moi ⇒ 404 (on ne distingue pas les deux : pas de fuite d'existence).
  const supprimees = await db
    .delete(schema.alerte)
    .where(
      and(
        eq(schema.alerte.id, c.req.param("id")),
        eq(schema.alerte.joueurId, c.var.joueurId!),
      ),
    )
    .returning({ id: schema.alerte.id });

  if (supprimees.length === 0) return c.json({ error: "Alerte introuvable" }, 404);
  return c.json({ ok: true });
});
