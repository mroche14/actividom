import { Hono } from "hono";
import { and, eq, inArray } from "drizzle-orm";
import { createNoteSchema } from "@actividom/shared";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import { recomputeCarte } from "../lib/carte.js";
import type { Env, Variables } from "../types.js";

export const notes = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * Liste des joueurs présents à une séance que le joueur courant peut/doit noter :
 * uniquement ceux encore « en calibration » (ou jamais notés, ou en réévaluation),
 * non encore notés par lui pour cette séance. C'est ce qui évite de lasser
 * (CONTEXT.md › Calibration).
 */
notes.get("/a-noter/:seanceId", requireJoueur, async (c) => {
  const seanceId = c.req.param("seanceId");
  const moi = c.var.joueurId!;
  const db = c.get("db") ?? getDb(c.env);

  const presents = await db
    .select({ joueurId: schema.inscription.joueurId })
    .from(schema.inscription)
    .where(eq(schema.inscription.seanceId, seanceId));
  const ids = presents.map((p) => p.joueurId).filter((id) => id !== moi);
  if (ids.length === 0) return c.json([]);

  const cartes = await db
    .select()
    .from(schema.carte)
    .where(inArray(schema.carte.joueurId, ids));
  const carteParJoueur = new Map(cartes.map((c) => [c.joueurId, c]));

  const dejaNotes = await db
    .select({ cible: schema.note.cibleJoueurId })
    .from(schema.note)
    .where(
      and(eq(schema.note.seanceId, seanceId), eq(schema.note.raterJoueurId, moi)),
    );
  const dejaSet = new Set(dejaNotes.map((d) => d.cible));

  const aNoterIds = ids.filter((id) => {
    if (dejaSet.has(id)) return false;
    const carte = carteParJoueur.get(id);
    return !carte || carte.statut === "en_calibration" || carte.reevaluationDemandee;
  });
  if (aNoterIds.length === 0) return c.json([]);

  return c.json(
    await db
      .select({ id: schema.joueur.id, pseudo: schema.joueur.pseudo, avatarUrl: schema.joueur.avatarUrl })
      .from(schema.joueur)
      .where(inArray(schema.joueur.id, aNoterIds)),
  );
});

/** Soumettre une note (5 axes + fair-play) puis recalculer la carte de la cible. */
notes.post("/", requireJoueur, async (c) => {
  const parsed = createNoteSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { seanceId, cibleJoueurId, axes, fairPlay } = parsed.data;
  const moi = c.var.joueurId!;

  if (cibleJoueurId === moi)
    return c.json({ error: "On ne se note pas soi-même." }, 400);

  const db = c.get("db") ?? getDb(c.env);

  // La présence du rater ET de la cible à la séance est requise.
  const presents = await db
    .select({ joueurId: schema.inscription.joueurId })
    .from(schema.inscription)
    .where(eq(schema.inscription.seanceId, seanceId));
  const setPresents = new Set(presents.map((p) => p.joueurId));
  if (!setPresents.has(moi) || !setPresents.has(cibleJoueurId))
    return c.json({ error: "Le noteur et la cible doivent être inscrits à la séance." }, 403);

  const valeurs = { ...axes, fairPlay };
  await db
    .insert(schema.note)
    .values({ id: crypto.randomUUID(), seanceId, raterJoueurId: moi, cibleJoueurId, ...valeurs })
    .onConflictDoUpdate({
      target: [schema.note.seanceId, schema.note.raterJoueurId, schema.note.cibleJoueurId],
      set: valeurs,
    });

  await recomputeCarte(db, cibleJoueurId);
  return c.json({ ok: true }, 201);
});
