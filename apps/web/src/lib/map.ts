import maplibregl, {
  type StyleSpecification,
  type ExpressionSpecification,
} from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";
import { Protocol } from "pmtiles";
import { layers, namedFlavor } from "@protomaps/basemaps";

/**
 * Utilitaires carte — basemap Protomaps servi depuis nos tuiles R2 (`.pmtiles`).
 *
 * La carte est « gratuite à vie » : un fichier PMTiles unique (Guadeloupe) vit
 * dans R2 (`swe-bucket/guadeloupe.pmtiles`) et le Worker le sert par plages
 * d'octets via `GET /tiles/:key` (P5.1/P5.5). Le navigateur lit ce fichier par
 * `Range` grâce au protocole `pmtiles://` enregistré sur MapLibre. Voir
 * README › Carte.
 */

// Centre + cadrage Guadeloupe. La bbox correspond aux tuiles réellement
// présentes dans R2 (extraites du build Protomaps, bbox -61.81,15.83,-60.99,16.52).
export const GUADELOUPE_CENTER: [number, number] = [-61.55, 16.24];
export const GUADELOUPE_BOUNDS: [number, number, number, number] = [
  -61.81, 15.83, -60.99, 16.52,
];
// maxBounds (panning) un peu plus large que les données, pour ne pas « buter »
// pile sur le bord des tuiles. Format MapLibre : [[ouest, sud], [est, nord]].
export const GUADELOUPE_MAX_BOUNDS: [[number, number], [number, number]] = [
  [-61.95, 15.72],
  [-60.85, 16.62],
];
export const DEFAULT_ZOOM = 9;
export const MIN_ZOOM = 8;

// Bleu océan pour la couche `background` : nos tuiles ne couvrent que la
// Guadeloupe, donc tout ce qui dépasse la côte est « hors données » et doit
// apparaître comme de la mer plutôt qu'un fond neutre.
const OCEAN = "#80deea";

// Assets Protomaps (glyphs + sprites) servis par le CDN public Protomaps.
// Seules les TUILES viennent de chez nous (R2) ; polices/icônes restent sur leur
// CDN gratuit — rien de payant, et aucune donnée sensible.
const SOURCE = "protomaps";
const GLYPHS =
  "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf";
const SPRITE = "https://protomaps.github.io/basemaps-assets/sprites/v4/light";

// Enregistrement du protocole `pmtiles://` — SINGLETON : MapLibre garde les
// protocoles dans un registre global, ré-enregistrer lèverait une erreur (et la
// double-invocation des effets en React StrictMode le déclencherait sinon).
let protocolRegistered = false;
export function ensurePMTilesProtocol() {
  if (protocolRegistered) return;
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  protocolRegistered = true;
}

/**
 * URL du fichier PMTiles, au format attendu par le protocole `pmtiles://`.
 *
 * Par défaut, une URL **relative** same-origin (`pmtiles:///tiles/...`) :
 * `fetch` la résout contre l'origine de la page, et en dev le proxy Vite route
 * `/tiles` vers le Worker (:8787) — pas de CORS. Surchargeable par
 * `VITE_PMTILES_URL` (ex. URL absolue du Worker en prod, à régler quand le CORS
 * Range cross-origin sera traité — P9).
 */
export function tileUrl(): string {
  const override = import.meta.env.VITE_PMTILES_URL as string | undefined;
  return override ?? "pmtiles:///tiles/guadeloupe.pmtiles";
}

/**
 * Construit le style MapLibre : source vector `pmtiles://` (nos tuiles) + les
 * couches du flavor Protomaps « light », libellés en français. La couche
 * `background` est repeinte en bleu océan (voir `OCEAN`).
 */
export function createMapStyle(): StyleSpecification {
  const baseLayers = layers(SOURCE, namedFlavor("light"), { lang: "fr" });
  const styledLayers = baseLayers.map((layer) =>
    // Narrowing sur `type` (et non `id`) pour que TS reconnaisse le `paint` du
    // BackgroundLayerSpecification (`background-color`).
    layer.type === "background"
      ? { ...layer, paint: { ...layer.paint, "background-color": OCEAN } }
      : layer,
  );

  return {
    version: 8,
    glyphs: GLYPHS,
    sprite: SPRITE,
    sources: {
      [SOURCE]: {
        type: "vector",
        url: tileUrl(),
        bounds: GUADELOUPE_BOUNDS,
        attribution: "Protomaps © OpenStreetMap",
      },
    },
    layers: styledLayers,
  };
}

// --- Marqueurs de séances (P5.3) ------------------------------------------

/**
 * Une séance géolocalisée à afficher sur la carte. Forme minimale : une séance
 * se tient sur un terrain (`lat`/`lng`) à une date (`debut`, epoch ms — comme
 * `seance.debut` côté API). En P5.3 on l'alimente avec des séances **mock**
 * (coords Guadeloupe) ; le câblage sur `GET /api/seances` (qui renvoie
 * `{ seance, terrain }`) viendra en P6.2.
 */
export interface SeanceMarker {
  id: string;
  nom: string;
  lat: number;
  lng: number;
  debut: number;
  /** « à venir » par défaut ; « active » = séance en cours (mise en avant). */
  statut?: "a_venir" | "active";
}

/** Propriétés portées par chaque feature de la source `seances`. */
export interface SeanceFeatureProps {
  id: string;
  nom: string;
  debut: number;
  statut: "a_venir" | "active";
}

// Identifiants de la source GeoJSON et des couches `circle` des séances.
// Trois couches empilées partagent la source `seances` :
//   - `session-pins-halo`  : halo flou et diffus (identité + lisibilité)
//   - `session-pins-pulse` : anneau « radar » animé, séances actives seulement
//   - `session-pins`        : le pin net, par-dessus
export const SEANCES_SOURCE = "seances";
export const SEANCES_LAYER = "session-pins";
export const SEANCES_HALO_LAYER = "session-pins-halo";
export const SEANCES_PULSE_LAYER = "session-pins-pulse";

/**
 * Couleur du pin par statut, alignée sur les tokens « Lagon & Gazon »
 * (cf. DESIGN.md) : une séance « active » ressort en **mangue** (coucher de
 * soleil, couleur désignée de l'« actif »), une séance « à venir » (défaut) en
 * **lagon** (turquoise Caraïbe, l'accent « carte »).
 */
export const seanceColorExpression: ExpressionSpecification = [
  "match",
  ["get", "statut"],
  "active",
  "#ff7a3c", // --mangue
  "a_venir",
  "#0fb5c9", // --lagon
  // défaut (statut inattendu)
  "#0fb5c9",
];

/**
 * Rayon du pin : les séances « actives » sont un peu plus grosses que les
 * « à venir », et toutes grossissent au survol (`feature-state.hover`, alimenté
 * par MapView). Requiert `promoteId:"id"` sur la source pour cibler par id.
 */
export const seanceRadiusExpression: ExpressionSpecification = [
  "case",
  ["boolean", ["feature-state", "hover"], false],
  ["match", ["get", "statut"], "active", 13, 11],
  ["match", ["get", "statut"], "active", 9, 7],
];

/**
 * Rayon du halo diffus posé sous chaque pin : légèrement plus large pour les
 * séances « actives », histoire d'asseoir leur présence sur la carte.
 */
export const seanceHaloRadiusExpression: ExpressionSpecification = [
  "match",
  ["get", "statut"],
  "active",
  21,
  16,
];

/** Opacité du halo : un peu plus marquée pour les séances « actives ». */
export const seanceHaloOpacityExpression: ExpressionSpecification = [
  "match",
  ["get", "statut"],
  "active",
  0.24,
  0.14,
];

/** Filtre ne retenant que les séances « actives » (anneau pulsant, ballon). */
export const seanceActiveFilter: ExpressionSpecification = [
  "==",
  ["get", "statut"],
  "active",
];

/** Convertit les séances en FeatureCollection de points pour la source GeoJSON. */
export function seancesToGeoJSON(
  seances: SeanceMarker[],
): FeatureCollection<Point, SeanceFeatureProps> {
  return {
    type: "FeatureCollection",
    features: seances.map((s) => ({
      type: "Feature",
      id: s.id,
      geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      properties: {
        id: s.id,
        nom: s.nom,
        debut: s.debut,
        statut: s.statut ?? "a_venir",
      },
    })),
  };
}

/**
 * Cadre la carte sur les séances (si présentes) sans surzoomer sur un point
 * unique. Animation coupée (`duration:0`) pour un rendu déterministe au montage.
 */
export function fitBoundsToSeances(
  map: maplibregl.Map,
  seances: SeanceMarker[],
): void {
  if (seances.length === 0) return;
  const bounds = new maplibregl.LngLatBounds();
  for (const s of seances) bounds.extend([s.lng, s.lat]);
  map.fitBounds(bounds, { padding: 64, maxZoom: 13, duration: 0 });
}
