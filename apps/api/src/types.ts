import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type { Auth } from "./auth.js";
import type { PushSender } from "./lib/notifications.js";

/** Bindings Cloudflare (déclarés dans wrangler.toml) + secrets. */
export interface Env {
  DB: D1Database;
  TILES: R2Bucket;
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID?: string;
  APPLE_CLIENT_SECRET?: string;
}

/** Variables ajoutées au contexte Hono par les middlewares (ex. joueur authentifié). */
export interface Variables {
  /**
   * Instance Better Auth partagée, posée par le middleware racine d'`index.ts`.
   * Injectable en test pour stuber la frontière `api.getSession` sans réseau ni D1.
   */
  auth?: Auth;
  /**
   * Handle Drizzle posé par le middleware racine d'`index.ts` (= `getDb(env)`,
   * donc D1 en prod). Injectable en test avec une base **libsql in-memory**
   * (`creerDbDeTest()`), symétriquement à `auth`. Typé sur le supertype commun
   * `BaseSQLiteDatabase<"async", …>` : les deux drivers (D1 et libsql) sont
   * asynchrones et bâtis sur le même `schema`, donc tous deux assignables ici.
   */
  db?: BaseSQLiteDatabase<"async", unknown, typeof import("./db/schema.js")>;
  /**
   * Frontière d'envoi Web Push, posée par le middleware racine d'`index.ts`
   * (= `creerWebPushSender(env)`). Injectable en test pour MOCKER l'envoi (P4.4),
   * comme `auth`/`db` : le matching d'alertes à la création de séance l'appelle
   * via `c.get("pushSender")`.
   */
  pushSender?: PushSender;
  joueurId?: string;
}
