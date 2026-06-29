import { Hono } from "hono";
import { and, count, eq, gte, inArray } from "drizzle-orm";
import { createSeanceSchema, haversineKm } from "@actividom/shared";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import { notifierNouvelleSeance } from "../lib/notifications.js";
import { creerWebPushSender } from "../lib/webpush.js";
import type { Env, Variables } from "../types.js";

export const seances = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * Séances à venir, avec leur terrain ET le compte d'inscrits (jauge de la
 * liste). Filtre optionnel ?lat=&lng=&km= (proxy distance).
 *
 * Forme : `[{ seance, terrain, inscrits: <number> }]`. Le compte est obtenu par
 * UNE agrégation `count`/`group by` sur `inscription`, restreinte aux séances
 * listées (`inArray`) — pas de N+1. `inscrits` est DÉRIVÉ (jamais stocké),
 * indicatif, jamais bloquant (cf. P2.3) ; cohérent avec la jauge du détail.
 */
seances.get("/", async (c) => {
  const db = c.get("db") ?? getDb(c.env);
  const rows = await db
    .select({ seance: schema.seance, terrain: schema.terrain })
    .from(schema.seance)
    .innerJoin(schema.terrain, eq(schema.seance.terrainId, schema.terrain.id))
    .where(gte(schema.seance.debut, Date.now()));

  // Compte d'inscrits par séance, en une seule requête agrégée (les séances
  // sans inscrit n'apparaissent pas dans le résultat ⇒ défaut 0 au mappage).
  const ids = rows.map((r) => r.seance.id);
  const comptes =
    ids.length === 0
      ? []
      : await db
          .select({
            seanceId: schema.inscription.seanceId,
            n: count(),
          })
          .from(schema.inscription)
          .where(inArray(schema.inscription.seanceId, ids))
          .groupBy(schema.inscription.seanceId);
  const inscritsParSeance = new Map(comptes.map((x) => [x.seanceId, x.n]));

  const enrichies = rows.map((r) => ({
    seance: r.seance,
    terrain: r.terrain,
    inscrits: inscritsParSeance.get(r.seance.id) ?? 0,
  }));

  const lat = Number(c.req.query("lat"));
  const lng = Number(c.req.query("lng"));
  const km = Number(c.req.query("km"));
  if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(km)) {
    return c.json(
      enrichies.filter(
        (r) =>
          haversineKm(
            { lat, lng },
            { lat: r.terrain.lat, lng: r.terrain.lng },
          ) <= km,
      ),
    );
  }
  return c.json(enrichies);
});

/**
 * Détail d'une séance : terrain + liste des inscrits + jauge. PUBLIC (comme les
 * autres GET). La jauge est DÉRIVÉE (jamais stockée) : `{ inscrits: <count>,
 * ideal: seance.joueurIdeal }` — indicative, jamais bloquante (cf. P2.3).
 */
seances.get("/:id", async (c) => {
  const id = c.req.param("id");
  const db = c.get("db") ?? getDb(c.env);

  const [row] = await db
    .select({ seance: schema.seance, terrain: schema.terrain })
    .from(schema.seance)
    .innerJoin(schema.terrain, eq(schema.seance.terrainId, schema.terrain.id))
    .where(eq(schema.seance.id, id));
  if (!row) return c.json({ error: "Séance introuvable" }, 404);

  // Inscrits = jointure inscription ⋈ joueur ; on n'expose que id/pseudo/avatar
  // (pas les cartes/notes — hors-scope P3).
  const inscrits = await db
    .select({
      id: schema.joueur.id,
      pseudo: schema.joueur.pseudo,
      avatarUrl: schema.joueur.avatarUrl,
    })
    .from(schema.inscription)
    .innerJoin(schema.joueur, eq(schema.inscription.joueurId, schema.joueur.id))
    .where(eq(schema.inscription.seanceId, id));

  return c.json({
    seance: row.seance,
    terrain: row.terrain,
    inscrits,
    jauge: { inscrits: inscrits.length, ideal: row.seance.joueurIdeal },
  });
});

seances.post("/", requireJoueur, async (c) => {
  const parsed = createSeanceSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const { terrainId, debut, joueurIdeal, description } = parsed.data;

  const db = c.get("db") ?? getDb(c.env);
  const row = {
    id: crypto.randomUUID(),
    terrainId,
    organisateurJoueurId: c.var.joueurId!,
    debut: Date.parse(debut),
    joueurIdeal: joueurIdeal ?? null,
    description: description ?? null,
  };
  await db.insert(schema.seance).values(row);

  // L'organisateur est inscrit d'office.
  await db.insert(schema.inscription).values({
    id: crypto.randomUUID(),
    seanceId: row.id,
    joueurId: c.var.joueurId!,
  });

  // Matcher les Alertes couvrant le terrain et pousser une notif Web aux abonnés.
  // BEST-EFFORT : la notification ne doit JAMAIS faire échouer la création (201
  // garanti) — d'où le try/catch englobant, même si chaque envoi est déjà
  // best-effort dans `notifierNouvelleSeance`.
  try {
    const [terrainRow] = await db
      .select()
      .from(schema.terrain)
      .where(eq(schema.terrain.id, terrainId));
    if (terrainRow) {
      await notifierNouvelleSeance(
        db,
        row,
        terrainRow,
        c.get("pushSender") ?? creerWebPushSender(c.env),
      );
    }
  } catch {
    // On ignore : la séance est créée quoi qu'il arrive côté notification.
  }

  return c.json(row, 201);
});

/** S'inscrire à une séance (jamais refusé : la jauge est indicative). */
seances.post("/:id/inscription", requireJoueur, async (c) => {
  const seanceId = c.req.param("id");
  const db = c.get("db") ?? getDb(c.env);
  const existe = await db
    .select()
    .from(schema.inscription)
    .where(
      and(
        eq(schema.inscription.seanceId, seanceId),
        eq(schema.inscription.joueurId, c.var.joueurId!),
      ),
    );
  if (existe.length > 0) return c.json({ ok: true, deja: true });

  await db.insert(schema.inscription).values({
    id: crypto.randomUUID(),
    seanceId,
    joueurId: c.var.joueurId!,
  });
  return c.json({ ok: true }, 201);
});
