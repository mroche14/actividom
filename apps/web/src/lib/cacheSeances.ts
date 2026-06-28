/**
 * Cache applicatif (localStorage) de la dernière liste de séances LUE (P7.3).
 *
 * Le shell de l'app (HTML/JS/CSS) est déjà précaché par vite-plugin-pwa ⇒ l'app
 * se charge hors-ligne ; ce qui manque, c'est le cache des DONNÉES. On persiste
 * la dernière réponse de `GET /api/seances` pour pouvoir afficher « la dernière
 * liste connue » quand le réseau est absent (terrains à mauvaise couverture).
 *
 * Lecture seule : on ne met en cache que des données déjà servies par l'API ; on
 * ne crée jamais de séance hors-ligne ici. La lecture est robuste au JSON
 * corrompu / au schéma obsolète (try/catch ⇒ `null`, on retombe sur le réseau).
 */
import type { SeanceListItem } from "./seances.js";

/** Clé localStorage du cache des séances (namespacée `swe.`). */
const CLE = "swe.cache.seances";

/** Enveloppe persistée : la liste + l'instant d'écriture (epoch ms). */
export interface CacheSeances {
  seances: SeanceListItem[];
  horodatage: number;
}

/**
 * Lit la dernière liste connue depuis localStorage, ou `null` si absente /
 * illisible (JSON corrompu, forme inattendue, localStorage indisponible). Ne
 * lève jamais : l'appelant retombe simplement sur l'état « pas de cache ».
 */
export function lireCacheSeances(): CacheSeances | null {
  try {
    const brut = localStorage.getItem(CLE);
    if (!brut) return null;
    const parse = JSON.parse(brut) as unknown;
    // Validation minimale de forme : `seances` doit être un tableau.
    if (
      typeof parse !== "object" ||
      parse === null ||
      !Array.isArray((parse as CacheSeances).seances)
    ) {
      return null;
    }
    const { seances, horodatage } = parse as CacheSeances;
    return { seances, horodatage: typeof horodatage === "number" ? horodatage : 0 };
  } catch {
    return null;
  }
}

/**
 * Ancienneté lisible d'un horodatage de cache (« à l'instant », « il y a 5 min »,
 * « il y a 2 h », « il y a 3 j ») pour informer le joueur de la fraîcheur de la
 * liste affichée hors-ligne. Pur ⇒ testable sans horloge réelle (`maintenant`
 * injectable).
 */
export function formatAnciennete(horodatage: number, maintenant: number = Date.now()): string {
  const deltaMin = Math.max(0, Math.floor((maintenant - horodatage) / 60_000));
  if (deltaMin < 1) return "à l'instant";
  if (deltaMin < 60) return `il y a ${deltaMin} min`;
  const deltaH = Math.floor(deltaMin / 60);
  if (deltaH < 24) return `il y a ${deltaH} h`;
  const deltaJ = Math.floor(deltaH / 24);
  return `il y a ${deltaJ} j`;
}

/**
 * Écrit la liste fraîchement reçue de l'API dans le cache, horodatée à
 * maintenant. Silencieuse en cas d'échec (quota plein, mode privé) : le cache
 * est un bonus, jamais un point de défaillance du chemin nominal.
 */
export function ecrireCacheSeances(seances: SeanceListItem[]): void {
  try {
    const charge: CacheSeances = { seances, horodatage: Date.now() };
    localStorage.setItem(CLE, JSON.stringify(charge));
  } catch {
    // Ignoré volontairement : un cache non écrit ne doit pas casser l'affichage.
  }
}
