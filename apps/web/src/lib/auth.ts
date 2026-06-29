import { api } from "./api.js";
import { ecrireToken, effacerToken, lireToken } from "./token.js";

/**
 * Client d'authentification front (e-mail + mot de passe via Better Auth).
 *
 * On parle DIRECTEMENT aux endpoints Better Auth montés sous `/api/auth/*`
 * (`sign-up/email`, `sign-in/email`, `sign-out`) en `fetch`, sans dépendance au
 * client officiel : on reste cohérent avec `api.ts` et léger en bundle.
 *
 * Auth par TOKEN : à la connexion/inscription réussie, Better Auth (plugin
 * `bearer`) renvoie le jeton de session dans l'en-tête `set-auth-token` (exposé
 * par le CORS du Worker). On le persiste (`token.ts`) ; `api.ts` l'enverra
 * ensuite en `Authorization: Bearer …` sur chaque requête.
 */

/** Erreur d'auth portant le statut HTTP (401 mauvais identifiants, 422 e-mail déjà pris, 400 invalide…). */
export class AuthErreur extends Error {
  constructor(
    public statut: number,
    message: string,
  ) {
    super(message);
    this.name = "AuthErreur";
  }
}

async function appel(chemin: string, corps: unknown): Promise<void> {
  const res = await fetch(`${api.BASE}${chemin}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(corps),
  });
  const token = res.headers.get("set-auth-token");
  if (token) ecrireToken(token);
  if (!res.ok) {
    let message = `Erreur ${res.status}`;
    try {
      const j = (await res.json()) as { message?: string };
      if (j?.message) message = j.message;
    } catch {
      /* corps non-JSON : on garde le message générique */
    }
    throw new AuthErreur(res.status, message);
  }
}

/** Crée un compte e-mail + mot de passe puis ouvre la session (token stocké). */
export function inscription(email: string, motDePasse: string, nom: string): Promise<void> {
  return appel("/api/auth/sign-up/email", { email, password: motDePasse, name: nom });
}

/** Connecte un compte existant (token stocké). */
export function connexion(email: string, motDePasse: string): Promise<void> {
  return appel("/api/auth/sign-in/email", { email, password: motDePasse });
}

/** Ferme la session côté serveur (best effort) puis efface le token local. */
export async function deconnexion(): Promise<void> {
  const token = lireToken();
  try {
    await fetch(`${api.BASE}/api/auth/sign-out`, {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    /* réseau indisponible : on efface quand même le token local */
  }
  effacerToken();
}
