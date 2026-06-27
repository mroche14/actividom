/**
 * Constantes et règles du domaine SWE.
 * Traduction directe du glossaire (voir CONTEXT.md à la racine).
 * Ce fichier est la source de vérité partagée entre le front (React) et le back (Worker).
 */

// --- Notation / Carte joueur (style FIFA) ---------------------------------

/** Les 5 axes de jeu notés par les pairs. Le Fair-play est séparé (voir CONTEXT.md). */
export const AXES = [
  { key: "vitesse", label: "Vitesse" },
  { key: "technique", label: "Technique" },
  { key: "passe", label: "Passe" },
  { key: "defense", label: "Défense" },
  { key: "physique", label: "Physique" },
] as const;

export type AxeKey = (typeof AXES)[number]["key"];
export const AXE_KEYS = AXES.map((a) => a.key) as AxeKey[];

/** Échelle de notation d'un axe (et du fair-play) donnée par un pair. */
export const RATING_MIN = 1;
export const RATING_MAX = 5;

/**
 * Nombre de notes de pairs indépendantes à partir duquel une carte passe
 * de « En calibration » à « Calibrée » et n'est plus proposée à la notation.
 * Voir CONTEXT.md › Calibration.
 */
export const CALIBRATION_THRESHOLD = 3;

export type CalibrationStatut = "en_calibration" | "calibree";

export function calibrationStatut(nbNotes: number): CalibrationStatut {
  return nbNotes >= CALIBRATION_THRESHOLD ? "calibree" : "en_calibration";
}

/** Convertit une note d'axe 1..5 vers l'échelle d'affichage 0..99 de la carte FIFA. */
export function to99(note1to5: number): number {
  return Math.round((note1to5 / RATING_MAX) * 99);
}

/**
 * Note globale (le gros chiffre de la carte) = moyenne des 5 axes, en 0..99.
 * Le Fair-play n'entre PAS dans la note globale (CONTEXT.md › Note globale).
 */
export function noteGlobale(axes: Record<AxeKey, number>): number {
  const moyenne =
    AXE_KEYS.reduce((sum, k) => sum + (axes[k] ?? 0), 0) / AXE_KEYS.length;
  return to99(moyenne);
}

// --- Terrains & autorisations ---------------------------------------------

/** Comment on accède au terrain (CONTEXT.md › Nature d'accès). */
export const NATURE_ACCES = ["libre", "sur_accord", "payant"] as const;
export type NatureAcces = (typeof NATURE_ACCES)[number];

/** Capacité d'éclairage du terrain — déterminant pour les séances du soir. */
export const ECLAIRAGE = ["sans", "libre", "sur_demande"] as const;
export type Eclairage = (typeof ECLAIRAGE)[number];

/** Statut d'une autorisation (dimension administrative, surtout phase 2). */
export const AUTORISATION_STATUT = [
  "demandee",
  "accordee",
  "refusee",
  "expiree",
] as const;
export type AutorisationStatut = (typeof AUTORISATION_STATUT)[number];

// --- Alertes / rayon de trajet --------------------------------------------

/**
 * Vitesse moyenne (km/h) servant à convertir un « temps de trajet » d'alerte
 * en rayon à vol d'oiseau. Proxy GRATUIT d'une isochrone (CONTEXT.md › Rayon de trajet).
 */
export const VITESSE_MOYENNE_KMH = 35;
