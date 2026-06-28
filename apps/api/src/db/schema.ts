/**
 * Modèle de données SWE (Drizzle / SQLite-D1).
 * Chaque table reflète un terme du glossaire — voir CONTEXT.md à la racine.
 *
 * Note : l'authentification (Better Auth) gère SES PROPRES tables (user, session,
 * account, verification). `joueur` est le PROFIL métier, rattaché à l'utilisateur
 * d'auth par `userId`.
 */
import { sqliteTable, text, integer, real, unique } from "drizzle-orm/sqlite-core";

// Tables d'authentification gérées par Better Auth (user/session/account/
// verification). Ré-exportées ici pour que drizzle-kit (qui ne lit que
// drizzle.config.ts → ce fichier) et `getDb` les voient. Import SANS extension :
// le loader CJS de drizzle-kit ne sait pas réécrire `.js`→`.ts` pour cet import
// imbriqué (moduleResolution "Bundler" rend l'extension optionnelle côté tsc).
export * from "./auth-schema";

const now = () => Date.now();

// --- Joueur & Carte --------------------------------------------------------

export const joueur = sqliteTable("joueur", {
  id: text("id").primaryKey(), // = id utilisateur Better Auth
  pseudo: text("pseudo").notNull(),
  avatarUrl: text("avatar_url"),
  postePrefere: text("poste_prefere"), // gardien | defenseur | milieu | attaquant (NON noté)
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

/**
 * Carte (style FIFA) : agrégat dérivé des notes reçues. Une par joueur.
 * Les axes/global sont null tant que rien n'a été agrégé.
 * Voir CONTEXT.md › Carte, Note globale, Calibration.
 */
export const carte = sqliteTable("carte", {
  joueurId: text("joueur_id")
    .primaryKey()
    .references(() => joueur.id),
  vitesse: integer("vitesse"), // 0..99
  technique: integer("technique"),
  passe: integer("passe"),
  defense: integer("defense"),
  physique: integer("physique"),
  fairPlay: integer("fair_play"), // séparé de la note globale
  noteGlobale: integer("note_globale"), // 0..99
  nbNotes: integer("nb_notes").notNull().default(0), // raters distincts du cycle courant
  statut: text("statut").notNull().default("en_calibration"), // en_calibration | calibree
  reevaluationDemandee: integer("reevaluation_demandee", { mode: "boolean" })
    .notNull()
    .default(false),
  // Instant (ms) de la DERNIÈRE demande de réévaluation (null = jamais réévalué).
  // Borne le « cycle courant » : `recomputeCarte` n'agrège que les notes
  // postérieures (les anciennes restent en base = historique, mais ne comptent
  // plus → la nouvelle calibration remplace l'ancienne, CONTEXT.md › Réévaluation).
  // Colonne NULLABLE et sans défaut ⇒ migration additive et sûre.
  reevalueLe: integer("reevalue_le"),
  updatedAt: integer("updated_at").notNull().$defaultFn(now),
});

// --- Terrain ---------------------------------------------------------------

export const terrain = sqliteTable("terrain", {
  id: text("id").primaryKey(),
  nom: text("nom").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  commune: text("commune"),
  natureAcces: text("nature_acces").notNull().default("libre"), // libre | sur_accord | payant
  eclairage: text("eclairage").notNull().default("sans"), // sans | libre | sur_demande
  notes: text("notes"),
  creeParJoueurId: text("cree_par_joueur_id").references(() => joueur.id),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

// --- Séance & Inscription --------------------------------------------------

export const seance = sqliteTable("seance", {
  id: text("id").primaryKey(),
  terrainId: text("terrain_id")
    .notNull()
    .references(() => terrain.id),
  organisateurJoueurId: text("organisateur_joueur_id")
    .notNull()
    .references(() => joueur.id),
  debut: integer("debut").notNull(), // epoch ms
  joueurIdeal: integer("joueur_ideal"), // jauge indicative, jamais bloquante
  description: text("description"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

export const inscription = sqliteTable(
  "inscription",
  {
    id: text("id").primaryKey(),
    seanceId: text("seance_id")
      .notNull()
      .references(() => seance.id),
    joueurId: text("joueur_id")
      .notNull()
      .references(() => joueur.id),
    createdAt: integer("created_at").notNull().$defaultFn(now),
  },
  (t) => ({ uniq: unique().on(t.seanceId, t.joueurId) }),
);

// --- Notation (notes brutes des pairs) -------------------------------------

/**
 * Une note = une soumission d'un rater vers une cible POUR une séance,
 * couvrant les 5 axes (1..5) + le fair-play. Un rater ne note une cible
 * qu'une fois par séance (contrainte unique). Voir CONTEXT.md › Notation.
 */
export const note = sqliteTable(
  "note",
  {
    id: text("id").primaryKey(),
    seanceId: text("seance_id")
      .notNull()
      .references(() => seance.id),
    raterJoueurId: text("rater_joueur_id")
      .notNull()
      .references(() => joueur.id),
    cibleJoueurId: text("cible_joueur_id")
      .notNull()
      .references(() => joueur.id),
    vitesse: integer("vitesse").notNull(),
    technique: integer("technique").notNull(),
    passe: integer("passe").notNull(),
    defense: integer("defense").notNull(),
    physique: integer("physique").notNull(),
    fairPlay: integer("fair_play").notNull(),
    createdAt: integer("created_at").notNull().$defaultFn(now),
  },
  (t) => ({ uniq: unique().on(t.seanceId, t.raterJoueurId, t.cibleJoueurId) }),
);

// --- Alertes & Push --------------------------------------------------------

/**
 * Alerte : abonnement géographique d'un joueur. Le rayon est stocké en km
 * (déjà converti depuis des minutes si besoin). Voir CONTEXT.md › Alerte.
 */
export const alerte = sqliteTable("alerte", {
  id: text("id").primaryKey(),
  joueurId: text("joueur_id")
    .notNull()
    .references(() => joueur.id),
  libelle: text("libelle"),
  centreLat: real("centre_lat"),
  centreLng: real("centre_lng"),
  rayonKm: real("rayon_km"),
  communes: text("communes"), // JSON array de communes, ou null
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

export const pushSubscription = sqliteTable("push_subscription", {
  id: text("id").primaryKey(),
  joueurId: text("joueur_id")
    .notNull()
    .references(() => joueur.id),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

// --- Institutions / Contacts / Autorisations (léger en MVP, complet phase 2) -

export const institution = sqliteTable("institution", {
  id: text("id").primaryKey(),
  nom: text("nom").notNull(),
  type: text("type"), // mairie | prive | association
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

export const contact = sqliteTable("contact", {
  id: text("id").primaryKey(),
  nom: text("nom").notNull(),
  role: text("role"),
  telephone: text("telephone"),
  institutionId: text("institution_id").references(() => institution.id),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

/** Lien terrain ↔ contact, qualifié par un rôle opérationnel (autorisation, éclairage, clé...). */
export const terrainContact = sqliteTable(
  "terrain_contact",
  {
    terrainId: text("terrain_id")
      .notNull()
      .references(() => terrain.id),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id),
    role: text("role").notNull().default("autorisation"), // autorisation | eclairage | cle | autre
  },
  (t) => ({ uniq: unique().on(t.terrainId, t.contactId, t.role) }),
);

export const autorisation = sqliteTable("autorisation", {
  id: text("id").primaryKey(),
  terrainId: text("terrain_id")
    .notNull()
    .references(() => terrain.id),
  institutionId: text("institution_id").references(() => institution.id),
  statut: text("statut").notNull().default("demandee"), // demandee | accordee | refusee | expiree
  documentUrl: text("document_url"), // phase 2 : PDF/photo stocké sur R2
  validiteDebut: integer("validite_debut"),
  validiteFin: integer("validite_fin"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});
