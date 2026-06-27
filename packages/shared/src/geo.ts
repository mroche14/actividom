/**
 * Calculs géographiques — pur, sans dépendance, donc exécutable aussi bien
 * dans le Worker (D1) que dans le front. Sert au matching des Alertes.
 */
import { VITESSE_MOYENNE_KMH } from "./domain.js";

export interface Coord {
  lat: number;
  lng: number;
}

const R_TERRE_KM = 6371;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Distance à vol d'oiseau entre deux points (km), formule haversine. */
export function haversineKm(a: Coord, b: Coord): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R_TERRE_KM * Math.asin(Math.sqrt(h));
}

/**
 * Convertit un « temps de trajet » (minutes) en rayon (km) à vol d'oiseau.
 * Ce n'est PAS une isochrone routière : voir CONTEXT.md › Rayon de trajet.
 */
export function rayonKmFromMinutes(
  minutes: number,
  kmh: number = VITESSE_MOYENNE_KMH,
): number {
  return (minutes / 60) * kmh;
}

/** Vrai si `point` est dans le rayon (km) autour de `centre`. */
export function isWithin(centre: Coord, point: Coord, rayonKm: number): boolean {
  return haversineKm(centre, point) <= rayonKm;
}
