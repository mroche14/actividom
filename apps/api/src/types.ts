import type { Auth } from "./auth.js";

/** Bindings Cloudflare (déclarés dans wrangler.toml) + secrets. */
export interface Env {
  DB: D1Database;
  TILES: R2Bucket;
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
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
  joueurId?: string;
}
