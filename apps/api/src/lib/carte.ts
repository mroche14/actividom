/**
 * Logique de calibration : recalcule la Carte d'un joueur à partir de toutes
 * les notes reçues. C'est le cœur du système de niveau (CONTEXT.md › Calibration).
 */
import { eq } from "drizzle-orm";
import {
  AXE_KEYS,
  to99,
  calibrationStatut,
  CALIBRATION_THRESHOLD,
} from "@swe/shared";
import type { Db } from "../db/index.js";
import { schema } from "../db/index.js";

export async function recomputeCarte(db: Db, joueurId: string): Promise<void> {
  const notes = await db
    .select()
    .from(schema.note)
    .where(eq(schema.note.cibleJoueurId, joueurId));

  if (notes.length === 0) return;

  // Moyenne par axe (échelle 1..5), puis conversion 0..99 pour la carte.
  const moy = (pick: (n: (typeof notes)[number]) => number) =>
    notes.reduce((s, n) => s + pick(n), 0) / notes.length;

  const axes99 = Object.fromEntries(
    AXE_KEYS.map((k) => [k, to99(moy((n) => n[k]))]),
  ) as Record<(typeof AXE_KEYS)[number], number>;

  const fairPlay99 = to99(moy((n) => n.fairPlay));
  const noteGlobale = Math.round(
    AXE_KEYS.reduce((s, k) => s + axes99[k], 0) / AXE_KEYS.length,
  );

  // Un « rater » distinct compte pour la calibration (seuil ~3).
  const nbRaters = new Set(notes.map((n) => n.raterJoueurId)).size;
  const statut = calibrationStatut(nbRaters);

  await db
    .insert(schema.carte)
    .values({
      joueurId,
      ...axes99,
      fairPlay: fairPlay99,
      noteGlobale,
      nbNotes: nbRaters,
      statut,
      reevaluationDemandee: false,
      updatedAt: Date.now(),
    })
    .onConflictDoUpdate({
      target: schema.carte.joueurId,
      set: {
        ...axes99,
        fairPlay: fairPlay99,
        noteGlobale,
        nbNotes: nbRaters,
        statut,
        updatedAt: Date.now(),
      },
    });
}

export const SEUIL_CALIBRATION = CALIBRATION_THRESHOLD;
