import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { to99 } from "@actividom/shared";
import { recomputeCarte } from "./carte.js";
import { creerDbDeTest } from "../test/db.js";
import { joueur, terrain, seance, carte, note } from "../db/schema.js";

/** Type de la base de test (libsql in-memory) — assignable à `Variables.db`. */
type DbDeTest = Awaited<ReturnType<typeof creerDbDeTest>>;

/**
 * Test unitaire de `recomputeCarte` (P3.5) : « cycle de réévaluation — la nouvelle
 * calibration REMPLACE l'ancienne ».
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Avant P3.5, `recomputeCarte` moyennait TOUTES les notes reçues et ne purgeait
 * jamais `reevaluationDemandee` → contraire à CONTEXT.md › Réévaluation (« la
 * nouvelle calibration remplace l'ancienne ») et un joueur réévalué restait « à
 * noter » indéfiniment. La correction borne le « cycle courant » à la colonne
 * `carte.reevalueLe` (instant de la dernière demande de réévaluation, posé par
 * `POST /me/reevaluation`) : seules les notes `createdAt >= reevalueLe` comptent,
 * et le flag se purge dès que le seuil est réatteint dans ce cycle.
 *
 * On teste `recomputeCarte` DIRECTEMENT (pas via la route) pour piloter les deux
 * leviers du cycle de façon 100 % DÉTERMINISTE, sans dépendre de l'horloge :
 *  - `note.createdAt` est posé EXPLICITEMENT à l'insert (pas le `$defaultFn(now)`) ;
 *  - `carte.reevalueLe` est posé EXPLICITEMENT par un `update` (simule l'endpoint).
 * Ainsi la frontière `createdAt >= reevalueLe` est exacte et reproductible.
 *
 * Base = vraie SQLite in-memory (`creerDbDeTest`, migrations `*.sql` réelles dont
 * la 0002 qui ajoute `reevalue_le`), donc les requêtes Drizzle sont celles de prod.
 */

const CIBLE = "cible";
const ORG = "j_org";
const S_OLD = "s_old";
const S_NEW = "s_new";
const JOUR_MS = 86_400_000;

/** Les 5 axes (1..5) + fair-play tous à `v` — colonnes NOT NULL de `note`. */
function axes(v: number) {
  return { vitesse: v, technique: v, passe: v, defense: v, physique: v, fairPlay: v };
}

/**
 * Seede le graphe minimal pour insérer des notes ciblant CIBLE : la cible, un
 * organisateur (FK séance), les raters, un terrain et DEUX séances (cycle 0 =
 * `S_OLD`, cycle 1 = `S_NEW`). `recomputeCarte` ne lit que les notes — pas besoin
 * d'inscriptions ici.
 */
async function semer(db: DbDeTest, raters: string[]) {
  await db.insert(joueur).values([
    { id: ORG, pseudo: "Orga" },
    { id: CIBLE, pseudo: "Cible" },
    ...raters.map((id) => ({ id, pseudo: id })),
  ]);
  await db.insert(terrain).values({ id: "t_1", nom: "Terrain", lat: 16.24, lng: -61.53 });
  await db.insert(seance).values([
    { id: S_OLD, terrainId: "t_1", organisateurJoueurId: ORG, debut: Date.now() },
    { id: S_NEW, terrainId: "t_1", organisateurJoueurId: ORG, debut: Date.now() + JOUR_MS },
  ]);
}

/** Pose une note `rater → CIBLE` sur `seanceId` avec un `createdAt` EXPLICITE (frontière du cycle). */
async function poser(
  db: DbDeTest,
  seanceId: string,
  rater: string,
  v: number,
  createdAt: number,
) {
  await db.insert(note).values({
    id: `n_${seanceId}_${rater}`,
    seanceId,
    raterJoueurId: rater,
    cibleJoueurId: CIBLE,
    ...axes(v),
    createdAt,
  });
}

/** Lit la carte de CIBLE (ou `undefined` si absente). */
async function lireCarte(db: DbDeTest) {
  const [c] = await db.select().from(carte).where(eq(carte.joueurId, CIBLE));
  return c;
}

describe("recomputeCarte — cycle de réévaluation (scoping au cycle courant + purge du flag)", () => {
  it("recalibre sur les SEULES notes du cycle courant et purge le flag au seuil", async () => {
    const db = await creerDbDeTest();
    await semer(db, ["r1", "r2", "r3"]);

    // --- Cycle 0 (avant toute réévaluation) : 3 raters distincts notent à 2.
    await poser(db, S_OLD, "r1", 2, 1000);
    await poser(db, S_OLD, "r2", 2, 1001);
    await poser(db, S_OLD, "r3", 2, 1002);
    await recomputeCarte(db, CIBLE);

    const c0 = await lireCarte(db);
    expect(c0?.statut).toBe("calibree"); // 3 raters ≥ seuil
    expect(c0?.nbNotes).toBe(3);
    expect(c0?.noteGlobale).toBe(to99(2)); // 40
    expect(c0?.reevaluationDemandee).toBe(false);

    // --- Réévaluation à T=5000 : borne le nouveau cycle + rouvre la calibration
    // (simule `POST /me/reevaluation`, posé directement pour le déterminisme).
    await db
      .update(carte)
      .set({ reevalueLe: 5000, reevaluationDemandee: true, statut: "en_calibration" })
      .where(eq(carte.joueurId, CIBLE));

    // --- Cycle 1 : UN seul rater note à 5 APRÈS la borne (T=6000).
    await poser(db, S_NEW, "r1", 5, 6000);
    await recomputeCarte(db, CIBLE);

    const c1 = await lireCarte(db);
    // 1 rater DANS LE CYCLE (les 3 anciennes notes sont ignorées) ⇒ en calibration.
    expect(c1?.nbNotes).toBe(1);
    expect(c1?.statut).toBe("en_calibration");
    expect(c1?.reevaluationDemandee).toBe(true); // flag NON purgé (seuil pas atteint)
    // Les valeurs reflètent le NOUVEAU cycle (5), pas l'ancien (2).
    expect(c1?.noteGlobale).toBe(to99(5)); // 99, distinct de 40

    // --- Cycle 1 complété : 2 raters de plus après la borne ⇒ 3 raters du cycle.
    await poser(db, S_NEW, "r2", 5, 6001);
    await poser(db, S_NEW, "r3", 5, 6002);
    await recomputeCarte(db, CIBLE);

    const c2 = await lireCarte(db);
    expect(c2?.nbNotes).toBe(3); // 3 raters DU CYCLE (et non 6 notes au total)
    expect(c2?.statut).toBe("calibree");
    expect(c2?.reevaluationDemandee).toBe(false); // FLAG PURGÉ à la recalibration
    // La nouvelle calibration (99) REMPLACE l'ancienne (40) — CONTEXT › Réévaluation.
    expect(c2?.noteGlobale).toBe(to99(5));
  });

  it("rétro-compatibilité : reevalueLe = null ⇒ TOUTES les notes comptent (comportement d'origine)", async () => {
    const db = await creerDbDeTest();
    await semer(db, ["r1", "r2", "r3"]);
    await poser(db, S_OLD, "r1", 3, 1000);
    await poser(db, S_OLD, "r2", 3, 1001);
    await poser(db, S_OLD, "r3", 3, 1002);
    await recomputeCarte(db, CIBLE);

    const c = await lireCarte(db);
    expect(c?.reevalueLe).toBeNull(); // jamais réévalué
    expect(c?.nbNotes).toBe(3);
    expect(c?.statut).toBe("calibree");
    expect(c?.noteGlobale).toBe(to99(3)); // 59 — moyenne de toutes les notes
  });

  it("réévaluation toute fraîche (0 note du cycle) : la carte garde ses valeurs (historique), pas de réécriture", async () => {
    const db = await creerDbDeTest();
    await semer(db, ["r1", "r2", "r3"]);
    await poser(db, S_OLD, "r1", 2, 1000);
    await poser(db, S_OLD, "r2", 2, 1001);
    await poser(db, S_OLD, "r3", 2, 1002);
    await recomputeCarte(db, CIBLE);

    // Réévaluation : borne à T=5000, AUCUNE note postérieure pour l'instant.
    await db
      .update(carte)
      .set({ reevalueLe: 5000, reevaluationDemandee: true, statut: "en_calibration" })
      .where(eq(carte.joueurId, CIBLE));

    await recomputeCarte(db, CIBLE); // 0 note du cycle ⇒ `return` tôt

    const c = await lireCarte(db);
    // Valeurs d'origine PRÉSERVÉES (historique visible) ; l'état posé par la
    // réévaluation (en_calibration + reev=true) reste intact (pas écrasé).
    expect(c?.noteGlobale).toBe(to99(2)); // 40 — pas effacé
    expect(c?.statut).toBe("en_calibration");
    expect(c?.reevaluationDemandee).toBe(true);
  });
});
