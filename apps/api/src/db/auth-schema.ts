/**
 * Tables d'authentification Better Auth (Drizzle / SQLite-D1).
 *
 * ⚠️ NE PAS éditer à la main de façon créative : ces 4 tables sont la
 * transcription FIDÈLE du schéma core de Better Auth (paquet figé
 * `better-auth@1.6.22`), dérivée hors-ligne depuis sa source
 * `@better-auth/core` › `getAuthTables()` (configuration social-only,
 * sans plugin ni e-mail/mot de passe — voir `../auth.ts`).
 *
 * Conventions imposées par Better Auth (et NON par le métier) :
 *  - Les noms de colonnes SQL sont les `fieldName` camelCase de Better Auth
 *    (`emailVerified`, `createdAt`, `userId`…). L'adaptateur Drizzle résout
 *    les colonnes via ces clés (`getFieldName`) : les renommer en snake_case
 *    casserait l'accès runtime. On s'écarte donc volontairement du snake_case
 *    des tables métier de `schema.ts`.
 *  - `date`  → `integer({ mode: "timestamp" })` (Better Auth manipule des `Date`).
 *  - `boolean` → `integer({ mode: "boolean" })`.
 *  - `string`/`id` → `text`.
 *  - Les valeurs par défaut (`createdAt`, `updatedAt`, `emailVerified`) sont
 *    posées côté ORM (`$defaultFn`) car Better Auth les fournit lui-même ;
 *    elles n'émettent donc pas de `DEFAULT` SQL, ce qui colle à la migration
 *    native sqlite de Better Auth.
 *
 * Régénération (P9.1) : soit re-dériver depuis la source du paquet, soit
 * `npx @better-auth/cli generate` (nécessite réseau + une instance `auth`
 * statique, alors qu'ici on n'expose qu'une factory `createAuth(env)`).
 *
 * `joueur.id` (profil métier) = `user.id` (cf. en-tête de `schema.ts`).
 */
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

// --- Utilisateur d'authentification ----------------------------------------

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("emailVerified", { mode: "boolean" })
    .notNull()
    .$defaultFn(() => false),
  image: text("image"),
  createdAt: integer("createdAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updatedAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// --- Session ----------------------------------------------------------------

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expiresAt", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("createdAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updatedAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

// --- Compte OAuth (lien provider ↔ utilisateur) -----------------------------

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: integer("accessTokenExpiresAt", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refreshTokenExpiresAt", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("createdAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updatedAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// --- Vérification (jetons OTP / liens éphémères) ----------------------------

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expiresAt", { mode: "timestamp" }).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updatedAt", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});
