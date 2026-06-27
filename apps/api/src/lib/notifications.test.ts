import { describe, it, expect } from "vitest";
import { alerteCouvre } from "./notifications.js";
import type { AlerteZone, TerrainCible } from "./notifications.js";

/**
 * Test unitaire du prédicat de matching `alerteCouvre` (P4.4).
 *
 * POURQUOI (pour la prochaine itération, sans mon contexte) :
 * Le matching d'une Alerte sur un terrain se fait par rayon (haversine) OU par
 * commune (« et/ou » = OR, CONTEXT.md › Alerte). On verrouille ici la sémantique
 * AVANT de l'utiliser à la création de séance (`notifierNouvelleSeance`, couvert
 * dans seances.test.ts) : pur, sans base, donc isolable.
 *
 * Géométrie : centre en Guadeloupe + un terrain à ~5 km au nord (Δlat 0,045° ≈
 * 5,0 km : 1° lat ≈ 111 km). Donc rayon 10 km ⇒ couvre, rayon 2 km ⇒ ne couvre
 * pas — le pivot rayon est testé des deux côtés.
 */

const CENTRE = { lat: 16.24, lng: -61.53 }; // Pointe-à-Pitre / Le Gosier
// ~5,0 km au nord du centre (Δlat 0,045°). Commune renseignée pour le match commune.
const TERRAIN_5KM: TerrainCible = {
  id: "t_5km",
  nom: "Stade des Abymes",
  lat: 16.285,
  lng: -61.53,
  commune: "Les Abymes",
};

/** Construit une alerte « rayon seul » (communes null) centrée sur CENTRE. */
function alerteRayon(rayonKm: number): AlerteZone {
  return {
    joueurId: "j_x",
    centreLat: CENTRE.lat,
    centreLng: CENTRE.lng,
    rayonKm,
    communes: null,
  };
}

/** Construit une alerte « commune seule » (centre/rayon null). */
function alerteCommunes(communes: string[]): AlerteZone {
  return {
    joueurId: "j_x",
    centreLat: null,
    centreLng: null,
    rayonKm: null,
    communes: JSON.stringify(communes),
  };
}

describe("alerteCouvre", () => {
  it("match rayon : terrain à ~5 km, rayon 10 ⇒ true", () => {
    expect(alerteCouvre(alerteRayon(10), TERRAIN_5KM)).toBe(true);
  });

  it("hors rayon : terrain à ~5 km, rayon 2 ⇒ false (et pas de commune)", () => {
    expect(alerteCouvre(alerteRayon(2), TERRAIN_5KM)).toBe(false);
  });

  it("match commune : la commune du terrain figure dans la liste ⇒ true (sans rayon)", () => {
    expect(
      alerteCouvre(alerteCommunes(["Les Abymes", "Le Gosier"]), TERRAIN_5KM),
    ).toBe(true);
  });

  it("commune différente : la commune du terrain n'y est pas ⇒ false", () => {
    expect(alerteCouvre(alerteCommunes(["Baie-Mahault"]), TERRAIN_5KM)).toBe(false);
  });

  it("ni rayon ni commune (centre/rayon/communes tous null) ⇒ false", () => {
    const vide: AlerteZone = {
      joueurId: "j_x",
      centreLat: null,
      centreLng: null,
      rayonKm: null,
      communes: null,
    };
    expect(alerteCouvre(vide, TERRAIN_5KM)).toBe(false);
  });

  it("« et/ou » = OR : rayon hors zone MAIS commune dans la liste ⇒ true", () => {
    const rayonHorsMaisCommune: AlerteZone = {
      joueurId: "j_x",
      centreLat: CENTRE.lat,
      centreLng: CENTRE.lng,
      rayonKm: 2, // ne couvre pas le terrain à ~5 km…
      communes: JSON.stringify(["Les Abymes"]), // … mais la commune, si.
    };
    expect(alerteCouvre(rayonHorsMaisCommune, TERRAIN_5KM)).toBe(true);
  });

  it("terrain sans commune : seul le rayon peut couvrir", () => {
    const terrainSansCommune: TerrainCible = { ...TERRAIN_5KM, commune: null };
    // Commune ne peut pas matcher (terrain.commune null), mais le rayon oui.
    expect(alerteCouvre(alerteCommunes(["Les Abymes"]), terrainSansCommune)).toBe(false);
    expect(alerteCouvre(alerteRayon(10), terrainSansCommune)).toBe(true);
  });
});
