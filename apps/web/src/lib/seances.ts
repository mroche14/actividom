/**
 * Types de réponse de l'API séances + helpers d'affichage (P6.2).
 *
 * Les types reflètent ce que renvoient `GET /api/seances` (liste) et
 * `GET /api/seances/:id` (détail) — voir `apps/api/src/routes/seances.ts`.
 * Les libellés d'éclairage / nature d'accès et le format de jauge sont des purs
 * (testables sans DOM) ; la distance s'appuie sur `haversineKm` (@actividom/shared).
 */
import { haversineKm, type Coord, type Eclairage, type NatureAcces } from "@actividom/shared";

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

/**
 * Période d'une séance d'après l'heure locale de son début : « jour » (☀) ou
 * « soir » (🌙). Oriente la chip de la liste / du détail — une séance de jour se
 * joue à la lumière, une séance du soir compte sur l'éclairage du terrain.
 */
export function periodeSeance(epochMs: number): "jour" | "soir" {
  const heure = new Date(epochMs).getHours();
  return heure >= 7 && heure < 18 ? "jour" : "soir";
}

/**
 * Taux de remplissage de la jauge (0–100, borné) quand l'idéal est connu, sinon
 * `null` : la jauge n'affiche alors qu'un nombre d'inscrits, sans barre remplie.
 */
export function tauxJauge(inscrits: number, ideal: number | null): number | null {
  if (ideal == null || ideal <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((inscrits / ideal) * 100)));
}

/** Initiales (1–2 lettres majuscules) d'un pseudo, pour les pastilles d'avatar. */
export function initiales(pseudo: string): string {
  const mots = pseudo.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0]!.slice(0, 2).toUpperCase();
  return (mots[0]!.charAt(0) + mots[mots.length - 1]!.charAt(0)).toUpperCase();
}

/** Palette des pastilles d'avatar : teintes vives, lisibles avec un texte blanc. */
const TEINTES_PASTILLE = ["--gazon-deep", "--lagon-deep", "--mangue", "--hibiscus"] as const;

/**
 * Variable CSS de la palette pour la pastille d'un avatar, dérivée du pseudo de
 * façon déterministe (même pseudo ⇒ même couleur) — fallback quand pas d'avatar.
 */
export function teintePastille(pseudo: string): string {
  let hachage = 0;
  for (let i = 0; i < pseudo.length; i++) {
    hachage = (Math.imul(hachage, 31) + pseudo.charCodeAt(i)) >>> 0;
  }
  return TEINTES_PASTILLE[hachage % TEINTES_PASTILLE.length]!;
}
