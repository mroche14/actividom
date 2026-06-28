import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { requireJoueur } from "../middleware.js";
import type { Env, Variables } from "../types.js";

export const joueurs = new Hono<{ Bindings: Env; Variables: Variables }>();

/** Forme publique de la carte (sans `updatedAt`, interne) — partagée par les deux cas. */
function projeterCarte(c: typeof schema.carte.$inferSelect) {
  return {
    joueurId: c.joueurId,
    vitesse: c.vitesse,
    technique: c.technique,
    passe: c.passe,
    defense: c.defense,
    physique: c.physique,
    fairPlay: c.fairPlay,
    noteGlobale: c.noteGlobale,
    nbNotes: c.nbNotes,
    statut: c.statut,
    reevaluationDemandee: c.reevaluationDemandee,
  };
}

/**
 * Carte par défaut d'un joueur jamais noté (aucune ligne `carte`) : tout en
 * calibration. Même forme que `projeterCarte` (cohérence calibrée/provisoire).
 */
function carteProvisoire(joueurId: string) {
  return {
    joueurId,
    vitesse: null,
    technique: null,
    passe: null,
    defense: null,
    physique: null,
    fairPlay: null,
    noteGlobale: null,
    nbNotes: 0,
    statut: "en_calibration",
    reevaluationDemandee: false,
  };
}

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
 *
 * `reevalueLe = maintenant` borne le « cycle courant » de calibration : à partir
 * de cet instant, `recomputeCarte` n'agrège plus que les notes postérieures, donc
 * la nouvelle calibration REMPLACE l'ancienne (CONTEXT.md › Réévaluation) — les
 * notes antérieures restent en base (historique) mais ne pèsent plus.
 */
joueurs.post("/me/reevaluation", requireJoueur, async (c) => {
  const moi = c.var.joueurId!;
  const db = c.get("db") ?? getDb(c.env);
  const maintenant = Date.now();

  await db
    .insert(schema.carte)
    .values({
      joueurId: moi,
      statut: "en_calibration",
      reevaluationDemandee: true,
      reevalueLe: maintenant,
    })
    .onConflictDoUpdate({
      target: schema.carte.joueurId,
      set: {
        reevaluationDemandee: true,
        statut: "en_calibration",
        reevalueLe: maintenant,
        updatedAt: maintenant,
      },
    });

  return c.json({ ok: true });
});

/**
 * Carte publique d'un joueur (lecture seule, pas d'auth — cohérent avec les
 * autres GET du domaine).
 *
 * Trois cas (forme de réponse cohérente entre les deux 200) :
 *  - joueur inexistant (table `joueur`) ⇒ 404 `{ error: "Joueur introuvable" }` ;
 *  - joueur AVEC ligne `carte` ⇒ 200, la carte agrégée (axes 0..99, global,
 *    fair-play, nbNotes, statut, reevaluationDemandee) ;
 *  - joueur SANS carte (jamais noté) ⇒ 200, carte PROVISOIRE par défaut (tout
 *    null, nbNotes 0, statut "en_calibration"). Pas de 404 : le joueur existe
 *    bien, il n'a simplement pas encore d'agrégat (invariant « sans carte = en
 *    calibration », cf. `a-noter` / P3.1). La ligne `carte` n'apparaît qu'au
 *    1ᵉʳ `recomputeCarte` (1ʳᵉ note reçue).
 */
joueurs.get("/:id/carte", async (c) => {
  const id = c.req.param("id");
  const db = c.get("db") ?? getDb(c.env);

  const [j] = await db
    .select({ id: schema.joueur.id })
    .from(schema.joueur)
    .where(eq(schema.joueur.id, id));
  if (!j) return c.json({ error: "Joueur introuvable" }, 404);

  const [carte] = await db
    .select()
    .from(schema.carte)
    .where(eq(schema.carte.joueurId, id));

  return c.json(carte ? projeterCarte(carte) : carteProvisoire(id));
});
