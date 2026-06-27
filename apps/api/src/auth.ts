/**
 * Authentification — Better Auth, sessions stockées dans D1 (ADR aucun coût externe).
 * OAuth social (Google / Apple) : friction minimale, pas de dépendance e-mail.
 *
 * ⚠️ SKELETON : à finaliser. Better Auth génère ses propres tables
 * (user, session, account, verification) — lancer sa génération de schéma puis
 * `db:generate` + `db:migrate:local`. La configuration exacte de l'adaptateur
 * Drizzle/D1 est à brancher ici. Voir https://better-auth.com.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "./db/index.js";
import { creerOuMajProfilJoueur } from "./lib/profil.js";
import type { Env } from "./types.js";

export function createAuth(env: Env) {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_URL,
    database: drizzleAdapter(getDb(env), { provider: "sqlite" }),
    // Au premier login OAuth, Better Auth crée la ligne `user` ; ce hook
    // « après création » matérialise alors le PROFIL métier `joueur`
    // (pseudo/avatar dérivés de l'OAuth). Idempotent côté `joueur` (P1.3).
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await creerOuMajProfilJoueur(getDb(env), user);
          },
        },
      },
    },
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
      ...(env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET
        ? {
            apple: {
              clientId: env.APPLE_CLIENT_ID,
              clientSecret: env.APPLE_CLIENT_SECRET,
            },
          }
        : {}),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
