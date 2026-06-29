import { Hono } from "hono";
import { createTerrainSchema } from "@actividom/shared";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import type { Env, Variables } from "../types.js";

export const terrains = new Hono<{ Bindings: Env; Variables: Variables }>();

terrains.get("/", async (c) => {
  const db = c.get("db") ?? getDb(c.env);
  return c.json(await db.select().from(schema.terrain));
});

terrains.post("/", requireJoueur, async (c) => {
  const parsed = createTerrainSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { nom, coord, commune, natureAcces, eclairage, notes } = parsed.data;

  const db = c.get("db") ?? getDb(c.env);
  const row = {
    id: crypto.randomUUID(),
    nom,
    lat: coord.lat,
    lng: coord.lng,
    commune: commune ?? null,
    natureAcces,
    eclairage,
    notes: notes ?? null,
    creeParJoueurId: c.var.joueurId!,
  };
  await db.insert(schema.terrain).values(row);
  return c.json(row, 201);
});
