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
import { bearer } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "./db/index.js";
import { creerOuMajProfilJoueur } from "./lib/profil.js";
import type { Env } from "./types.js";

export function createAuth(env: Env) {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    // `baseURL` est INFÉRÉ de la requête (Worker multi-domaine : localhost:8787 en
    // dev, *.workers.dev en prod). On NE le fige PAS sur APP_URL, qui est l'origine
    // du FRONT (Pages), pas celle de l'API. APP_URL sert de `trustedOrigin` : le
    // contrôle anti-CSRF de Better Auth compare l'en-tête Origin à cette liste.
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(getDb(env), { provider: "sqlite" }),
    // Connexion e-mail + mot de passe, SANS vérification d'e-mail (on peut tester
    // tout de suite). Le mot de passe est HACHÉ (scrypt, salé) par Better Auth —
    // jamais stocké en clair. Min. 8 caractères par défaut.
    emailAndPassword: { enabled: true },
    // Auth par TOKEN (en plus du cookie) : le jeton de session revient dans l'en-tête
    // `set-auth-token` à la connexion ; le front l'envoie ensuite en
    // `Authorization: Bearer …`. Indispensable car le front (Pages) et l'API (Worker)
    // sont des SITES différents en prod ⇒ un cookie serait tiers (bloqué). Marche
    // aussi dans l'app Capacitor. Cf. ROADMAP M1.
    plugins: [bearer()],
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
