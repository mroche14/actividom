/**
 * Profil métier `joueur` : création / mise à jour au premier login (P1.3).
 *
 * Better Auth gère SES tables (`user`, `session`, …). Le PROFIL métier est la
 * table `joueur`, rattachée à l'utilisateur d'auth par `joueur.id === user.id`
 * (cf. en-tête de `db/schema.ts`). Cette fonction est appelée au **premier
 * login** via le hook `databaseHooks.user.create.after` de `../auth.ts`.
 *
 * Idempotente : un re-login (ou une mise à jour du profil OAuth côté
 * fournisseur) ré-applique pseudo/avatar SANS créer de doublon, via un `upsert`
 * sur la clé primaire `joueur.id`.
 */
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "../db/schema.js";

/**
 * Sous-ensemble du `User` de Better Auth réellement consommé ici. On ne dépend
 * que de ces champs (et on les rend optionnels/nullable) : certains
 * fournisseurs OAuth omettent `name`/`email` (ex. Apple n'envoie le nom qu'au
 * tout premier consentement). Le `User` de Better Auth (`name: string`,
 * `image?: string | null`, …) est assignable à ce type → aucun cast au branchement.
 */
export interface UtilisateurAuth {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

/**
 * Type de `db` volontairement générique sur le « kind » (sync/async) et le type
 * de résultat : il accepte aussi bien le Drizzle/D1 de prod
 * (`BaseSQLiteDatabase<'async', D1Result, …>`) que le Drizzle/libsql in-memory
 * des tests (`'async'`), voire un driver SQLite synchrone. Seul le `schema` est
 * contraint, pour garder le typage des requêtes.
 */
type DbSqlite = BaseSQLiteDatabase<any, any, typeof schema>;

/**
 * Dérive un pseudo non vide depuis le profil OAuth (la colonne `pseudo` est
 * NOT NULL) avec un repli déterministe :
 *   1. `user.name` nettoyé (espaces) si non vide, sinon
 *   2. la partie locale de l'e-mail (avant `@`), sinon
 *   3. `"Joueur"`.
 */
export function pseudoDepuis(user: UtilisateurAuth): string {
  const nom = user.name?.trim();
  if (nom) return nom;
  const partieLocale = user.email?.split("@")[0]?.trim();
  if (partieLocale) return partieLocale;
  return "Joueur";
}

/**
 * Crée la ligne `joueur` du profil, ou la met à jour si elle existe déjà
 * (upsert sur `joueur.id`). `avatarUrl` recopie `user.image` (null si absent).
 * `createdAt` est posé par le `$defaultFn` du schéma à la création et n'est pas
 * touché lors d'une mise à jour.
 */
export async function creerOuMajProfilJoueur(
  db: DbSqlite,
  user: UtilisateurAuth,
): Promise<void> {
  const pseudo = pseudoDepuis(user);
  const avatarUrl = user.image ?? null;
  await db
    .insert(schema.joueur)
    .values({ id: user.id, pseudo, avatarUrl })
    .onConflictDoUpdate({ target: schema.joueur.id, set: { pseudo, avatarUrl } })
    .run();
}
