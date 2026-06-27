/**
 * Tests des calculs géographiques (matching des Alertes).
 *
 * POURQUOI ces cas (l'itération suivante n'a pas mon raisonnement) :
 * - `haversineKm` et `rayonKmFromMinutes` alimentent le filtre « séances près de moi »
 *   et la conversion « temps de trajet → rayon » des alertes. Toute régression ici
 *   fausse silencieusement le matching → on verrouille les invariants tôt.
 * - PIÈGE FLOTTANTS : la haversine renvoie des doubles ; on n'utilise JAMAIS
 *   d'égalité stricte sur un résultat non trivial → `toBeCloseTo`. Les seuls `toBe`
 *   tolérés portent sur des valeurs exactes par construction (0, ou symétrie
 *   bit-à-bit du même calcul).
 */

import { describe, it, expect } from "vitest";
import { haversineKm, rayonKmFromMinutes, type Coord } from "./geo.js";
import { VITESSE_MOYENNE_KMH } from "./domain.js";

describe("haversineKm", () => {
  it("vaut exactement 0 entre un point et lui-même", () => {
    // Distance nulle = borne basse ; ici 0 est exact (asin(0) = 0), d'où toBe.
    const p: Coord = { lat: 16.24, lng: -61.53 }; // Basse-Terre, Guadeloupe
    expect(haversineKm(p, p)).toBe(0);
  });

  it("est symétrique : d(a,b) === d(b,a)", () => {
    // Même formule, signes au carré → résultat identique bit-à-bit, d'où toBe.
    const a: Coord = { lat: 16.24, lng: -61.53 };
    const b: Coord = { lat: 16.27, lng: -61.55 };
    expect(haversineKm(a, b)).toBe(haversineKm(b, a));
  });

  it("≈ 111 km pour 1° de latitude (méridien)", () => {
    // 1° de latitude ≈ 111.19 km (2·R·π/180). toBeCloseTo car résultat flottant.
    const d = haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(d).toBeCloseTo(111.19, 1);
  });

  it("croît avec l'éloignement (monotonie de base)", () => {
    // Garde-fou supplémentaire : un point plus loin doit donner une distance plus grande.
    const o: Coord = { lat: 0, lng: 0 };
    const proche = haversineKm(o, { lat: 0, lng: 1 });
    const loin = haversineKm(o, { lat: 0, lng: 2 });
    expect(loin).toBeGreaterThan(proche);
  });
});

describe("rayonKmFromMinutes", () => {
  it("60 min à la vitesse par défaut (35 km/h) → 35 km", () => {
    // (60/60)·35 = 35 : exact par construction, toBe.
    expect(rayonKmFromMinutes(60)).toBe(35);
  });

  it("0 min → 0 km (borne basse)", () => {
    expect(rayonKmFromMinutes(0)).toBe(0);
  });

  it("respecte une vitesse personnalisée : 30 min à 40 km/h → 20 km", () => {
    // (30/60)·40 = 20 : prouve que le paramètre kmh remplace bien le défaut.
    expect(rayonKmFromMinutes(30, 40)).toBe(20);
  });

  it("utilise VITESSE_MOYENNE_KMH par défaut", () => {
    // Le défaut explicite doit donner le même résultat que la constante passée à la main.
    expect(rayonKmFromMinutes(45)).toBe(rayonKmFromMinutes(45, VITESSE_MOYENNE_KMH));
  });
});
