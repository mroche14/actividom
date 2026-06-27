import { Hono } from "hono";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import type { Env, Variables } from "../types.js";

export const joueurs = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * Demande de réévaluation du joueur courant : rouvre sa calibration.
 *
 * Fidélité au glossaire (CONTEXT.md › Réévaluation : la demande « remet son
 * statut à calibrer » et le joueur est « noté à nouveau jusqu'à recalibration ») :
 * on pose sur sa `carte` `reevaluationDemandee = true` ET `statut = "en_calibration"`.
 * Conséquence directe : `GET /api/notes/a-noter/:seanceId` le réinclut (sa branche
 * `statut === "en_calibration" || reevaluationDemandee`), donc il redevient « à
 * noter » aux séances suivantes.
 *
 * UPSERT sur la PK `carte.joueurId` : un joueur jamais noté n'a pas encore de
 * ligne `carte` — l'`insert` la crée ; sinon l'`onConflictDoUpdate` lève le flag
 * et remet le statut, sans planter.
 */
joueurs.post("/me/reevaluation", requireJoueur, async (c) => {
  const moi = c.var.joueurId!;
  const db = c.get("db") ?? getDb(c.env);

  await db
    .insert(schema.carte)
    .values({ joueurId: moi, statut: "en_calibration", reevaluationDemandee: true })
    .onConflictDoUpdate({
      target: schema.carte.joueurId,
      set: { reevaluationDemandee: true, statut: "en_calibration", updatedAt: Date.now() },
    });

  return c.json({ ok: true });
});
