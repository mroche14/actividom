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
} from "@actividom/shared";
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
  // Cycle courant : on lit d'abord la carte existante pour récupérer `reevalueLe`
  // — l'instant de la dernière demande de réévaluation. Après une réévaluation, la
  // nouvelle calibration doit REMPLACER l'ancienne (CONTEXT.md › Réévaluation) :
  // seules les notes du cycle courant (postérieures à `reevalueLe`) comptent ; les
  // anciennes restent en base (historique visible) mais ne pèsent plus.
  const [carteExistante] = await db
    .select({ reevalueLe: schema.carte.reevalueLe })
    .from(schema.carte)
    .where(eq(schema.carte.joueurId, joueurId));
  const reevalueLe = carteExistante?.reevalueLe ?? null;

  const toutes = await db
    .select()
    .from(schema.note)
    .where(eq(schema.note.cibleJoueurId, joueurId));

  // Scope au cycle : si une réévaluation a eu lieu, on ignore les notes
  // antérieures (`createdAt < reevalueLe`). Sinon (jamais réévalué), TOUTES les
  // notes comptent — rétro-compatibilité stricte avec le comportement d'origine.
  const notes =
    reevalueLe == null ? toutes : toutes.filter((n) => n.createdAt >= reevalueLe);

  // Sous-ensemble vide : soit jamais noté, soit réévaluation toute fraîche (0 note
  // du nouveau cycle). On NE réécrit PAS brutalement la carte affichée — l'endpoint
  // de réévaluation a déjà posé statut=en_calibration + reev=true ; la carte garde
  // ses dernières valeurs (historique visible) en attendant les premières notes du
  // cycle. `return` tôt, comme le comportement « 0 note » d'origine.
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

  // Un « rater » distinct compte pour la calibration (seuil ~3), sur le cycle courant.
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
        // Purge du flag à la RECALIBRATION : dès que le seuil est réatteint dans le
        // cycle courant (statut "calibree"), la réévaluation est satisfaite → on
        // lève `reevaluationDemandee` pour que la cible sorte de « à noter ». Sinon
        // (encore en calibration) on le laisse tel quel. Auparavant le `set` ne
        // touchait JAMAIS ce flag → un joueur réévalué restait « à noter » indéfiniment.
        ...(statut === "calibree" ? { reevaluationDemandee: false } : {}),
        updatedAt: Date.now(),
      },
    });
}

export const SEUIL_CALIBRATION = CALIBRATION_THRESHOLD;
