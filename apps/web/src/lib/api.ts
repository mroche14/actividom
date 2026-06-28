const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { credentials: "include" });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * POST JSON authentifié par cookie de session (`credentials: "include"`).
 * Lève `Error("API <statut>")` si la réponse n'est pas 2xx — notamment `API 401`
 * quand aucune session n'est ouverte (login à venir, voir BACKLOG P1.4/P6.7).
 */
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * DELETE authentifié par cookie de session (`credentials: "include"`). Lève
 * `Error("API <statut>")` si la réponse n'est pas 2xx (`API 401` sans session,
 * `API 404` si la ressource n'est pas/plus à nous). Renvoie le JSON de réponse.
 */
async function del<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = { get, post, del, BASE };
