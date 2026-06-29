/**
 * Stockage du jeton de session — auth par TOKEN Bearer (pas par cookie).
 *
 * POURQUOI un token plutôt qu'un cookie : en prod le front (Cloudflare Pages) et
 * l'API (Worker) sont sur des SITES différents (`*.pages.dev` ↔ `*.workers.dev`)
 * ⇒ un cookie de session serait un cookie TIERS, bloqué par défaut par les
 * navigateurs. Un jeton envoyé en `Authorization: Bearer …` marche cross-site
 * (et dans l'app Capacitor). Cf. ROADMAP M1.
 *
 * Compromis assumé : le token vit en `localStorage` (lisible par du JS ⇒ surface
 * XSS). Acceptable à ce stade — c'est un jeton opaque, révocable, jamais le mot
 * de passe. `try/catch` car `localStorage` peut être indisponible (SSR, mode
 * privé strict).
 */
const CLE = "swe_auth_token";

export function lireToken(): string | null {
  try {
    return localStorage.getItem(CLE);
  } catch {
    return null;
  }
}

export function ecrireToken(token: string): void {
  try {
    localStorage.setItem(CLE, token);
  } catch {
    /* stockage indisponible : on ignore (l'utilisateur restera non connecté) */
  }
}

export function effacerToken(): void {
  try {
    localStorage.removeItem(CLE);
  } catch {
    /* ignore */
  }
}
