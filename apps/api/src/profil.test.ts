import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { creerOuMajProfilJoueur, pseudoDepuis } from "./lib/profil.js";
import { creerDbDeTest } from "./test/db.js";
import { joueur } from "./db/schema.js";

/**
 * Test de la création/MAJ du profil métier `joueur` au premier login (P1.3).
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Better Auth crée SA table `user` au login OAuth ; le PROFIL métier est la
 * table `joueur` (`joueur.id === user.id`). P1.3 branche un hook
 * `databaseHooks.user.create.after` qui appelle `creerOuMajProfilJoueur`. On
 * teste ICI cette fonction (pas le flux OAuth complet, qui exigerait des clés)
 * sur une **vraie** base SQLite in-memory construite depuis les migrations de
 * prod (cf. `./test/db.ts`) → on prouve le « Fait quand » du backlog : après
 * (création), une ligne `joueur` existe.
 *
 * Couverture :
 *  - création : pseudo + avatar dérivés du profil OAuth ;
 *  - idempotence : un re-login (même `id`) met à jour SANS créer de doublon ;
 *  - repli déterministe du pseudo quand le fournisseur n'envoie pas de `name`
 *    (cas réel : Apple n'envoie le nom qu'au tout premier consentement).
 */
describe("creerOuMajProfilJoueur", () => {
  it("crée une ligne joueur au premier login (pseudo + avatar dérivés de l'OAuth)", async () => {
    const db = await creerDbDeTest();

    await creerOuMajProfilJoueur(db, {
      id: "u_1",
      name: "Marie Dupont",
      email: "marie@ex.fr",
      image: "https://img/avatar.png",
    });

    const lignes = await db.select().from(joueur);
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({
      id: "u_1",
      pseudo: "Marie Dupont",
      avatarUrl: "https://img/avatar.png",
    });
  });

  it("est idempotent : un re-login met à jour le profil sans créer de doublon", async () => {
    const db = await creerDbDeTest();

    await creerOuMajProfilJoueur(db, {
      id: "u_1",
      name: "Marie Dupont",
      email: "marie@ex.fr",
      image: "https://img/avatar.png",
    });
    // Même utilisateur, profil OAuth mis à jour (nom raccourci, nouvel avatar).
    await creerOuMajProfilJoueur(db, {
      id: "u_1",
      name: "Marie D.",
      email: "marie@ex.fr",
      image: "https://img/v2.png",
    });

    const lignes = await db.select().from(joueur);
    expect(lignes).toHaveLength(1); // pas de doublon
    expect(lignes[0]?.pseudo).toBe("Marie D."); // mis à jour
    expect(lignes[0]?.avatarUrl).toBe("https://img/v2.png");
  });

  it("repli de pseudo : `name` absent => partie locale de l'e-mail", async () => {
    const db = await creerDbDeTest();

    await creerOuMajProfilJoueur(db, { id: "u_2", email: "jdoe@ex.fr", image: null });

    const [ligne] = await db.select().from(joueur).where(eq(joueur.id, "u_2"));
    expect(ligne?.pseudo).toBe("jdoe");
    expect(ligne?.avatarUrl).toBeNull(); // image null => avatar null
  });

  it('repli ultime : ni `name` ni `email` => "Joueur" (jamais de pseudo vide)', async () => {
    const db = await creerDbDeTest();

    await creerOuMajProfilJoueur(db, { id: "u_3" });

    const [ligne] = await db.select().from(joueur).where(eq(joueur.id, "u_3"));
    expect(ligne?.pseudo).toBe("Joueur");
  });
});

describe("pseudoDepuis (règle de repli, unité)", () => {
  it("préfère `name` nettoyé, puis la partie locale de l'e-mail, puis « Joueur »", () => {
    expect(pseudoDepuis({ id: "x", name: "  Léa  ", email: "lea@ex.fr" })).toBe(
      "Léa",
    );
    expect(pseudoDepuis({ id: "x", name: "   ", email: "lea@ex.fr" })).toBe("lea");
    expect(pseudoDepuis({ id: "x" })).toBe("Joueur");
  });
});
