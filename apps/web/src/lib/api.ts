import { lireToken } from "./token.js";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

/**
 * En-têtes de requête, avec le jeton de session en `Authorization: Bearer …`
 * s'il y en a un (auth par TOKEN, cf. `token.ts`). On garde aussi
 * `credentials: "include"` côté `fetch` : inoffensif, et permet le repli cookie
 * en local (même site). Fusionne d'éventuels en-têtes supplémentaires (ex.
 * `content-type` pour les POST).
 */
function entetes(extra?: Record<string, string>): Record<string, string> {
  const token = lireToken();
  return {
    ...(extra ?? {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: "include",
    headers: entetes(),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * POST JSON authentifié par jeton Bearer (`Authorization`), repli cookie en local.
 * Lève `Error("API <statut>")` si la réponse n'est pas 2xx — notamment `API 401`
 * quand aucune session n'est ouverte.
 */
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: entetes({ "content-type": "application/json" }),
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * DELETE authentifié par jeton Bearer (repli cookie en local). Lève
 * `Error("API <statut>")` si la réponse n'est pas 2xx (`API 401` sans session,
 * `API 404` si la ressource n'est pas/plus à nous). Renvoie le JSON de réponse.
 */
async function del<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "DELETE",
    credentials: "include",
    headers: entetes(),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = { get, post, del, BASE };
