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
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { schema } from "../db/index.js";

/**
 * Type de `db` aligné sur le seam d'injection (`Variables.db`, P2.x) et sur la
 * convention de `lib/profil.ts` : générique sur le « kind »/résultat, seul le
 * `schema` est contraint. Il accepte le Drizzle/D1 de prod ET le Drizzle/libsql
 * in-memory des tests — la route appelle `recomputeCarte` avec le `db` injecté
 * (`c.get("db") ?? getDb(c.env)`), donc le supertype, et non plus `getDb` direct.
 */
type DbSqlite = BaseSQLiteDatabase<any, any, typeof schema>;

export async function recomputeCarte(db: DbSqlite, joueurId: string): Promise<void> {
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
