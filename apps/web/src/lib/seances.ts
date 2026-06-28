/**
 * Types de réponse de l'API séances + helpers d'affichage (P6.2).
 *
 * Les types reflètent ce que renvoient `GET /api/seances` (liste) et
 * `GET /api/seances/:id` (détail) — voir `apps/api/src/routes/seances.ts`.
 * Les libellés d'éclairage / nature d'accès et le format de jauge sont des purs
 * (testables sans DOM) ; la distance s'appuie sur `haversineKm` (@swe/shared).
 */
import { haversineKm, type Coord, type Eclairage, type NatureAcces } from "@swe/shared";

/** Terrain tel qu'exposé par l'API (sous-ensemble lu par le front). */
export interface Terrain {
  id: string;
  nom: string;
  lat: number;
  lng: number;
  commune: string | null;
  natureAcces: NatureAcces;
  eclairage: Eclairage;
  notes: string | null;
}

/** Séance telle qu'exposée par l'API. `debut` = epoch ms. */
export interface Seance {
  id: string;
  terrainId: string;
  organisateurJoueurId: string;
  debut: number;
  joueurIdeal: number | null;
  description: string | null;
}

/** Élément de `GET /api/seances` : séance + terrain + compte d'inscrits (jauge). */
export interface SeanceListItem {
  seance: Seance;
  terrain: Terrain;
  inscrits: number;
}

/** Inscrit exposé par le détail (jamais les cartes/notes). */
export interface Inscrit {
  id: string;
  pseudo: string;
  avatarUrl: string | null;
}

/** Réponse de `GET /api/seances/:id`. */
export interface SeanceDetail {
  seance: Seance;
  terrain: Terrain;
  inscrits: Inscrit[];
  jauge: { inscrits: number; ideal: number | null };
}

const ECLAIRAGE_LABEL: Record<Eclairage, string> = {
  sans: "sans éclairage",
  libre: "éclairage libre",
  sur_demande: "éclairage sur demande",
};

/** Libellé FR lisible de l'éclairage d'un terrain. */
export function labelEclairage(eclairage: Eclairage): string {
  return ECLAIRAGE_LABEL[eclairage] ?? "éclairage inconnu";
}

const NATURE_ACCES_LABEL: Record<NatureAcces, string> = {
  libre: "accès libre",
  sur_accord: "accès sur accord",
  payant: "accès payant",
};

/** Libellé FR lisible de la nature d'accès d'un terrain. */
export function labelNatureAcces(natureAcces: NatureAcces): string {
  return NATURE_ACCES_LABEL[natureAcces] ?? "accès inconnu";
}

/**
 * Jauge lisible : `inscrits / idéal` quand l'idéal est connu, sinon juste le
 * nombre d'inscrits (la jauge oriente, ne bloque jamais).
 */
export function formatJauge(inscrits: number, ideal: number | null): string {
  return ideal != null ? `${inscrits} / ${ideal} joueurs` : `${inscrits} inscrits`;
}

/** Date/heure FR d'une séance (epoch ms). */
export function formatDateHeure(epochMs: number): string {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(epochMs));
}

/**
 * Distance à vol d'oiseau (km, arrondie) entre la position du joueur et le
 * terrain. `null` si la position n'est pas disponible ⇒ la distance est masquée.
 */
export function distanceKm(
  position: Coord | null,
  terrain: { lat: number; lng: number },
): number | null {
  if (!position) return null;
  return Math.round(haversineKm(position, { lat: terrain.lat, lng: terrain.lng }));
}
