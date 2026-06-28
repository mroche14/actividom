/**
 * Tests de l'utilitaire de cache offline des séances (P7.3).
 *
 * `localStorage` réel de jsdom. On prouve : aller-retour écriture/lecture,
 * robustesse au JSON corrompu / à la forme inattendue (⇒ `null`, jamais une
 * exception), et le formatage lisible de l'ancienneté (horloge injectée).
 */
import { describe, expect, it, beforeEach } from "vitest";
import {
  ecrireCacheSeances,
  formatAnciennete,
  lireCacheSeances,
} from "./cacheSeances.js";
import type { SeanceListItem } from "./seances.js";

const ITEMS: SeanceListItem[] = [
  {
    seance: {
      id: "s1",
      terrainId: "t1",
      organisateurJoueurId: "o1",
      debut: 1_700_000_000_000,
      joueurIdeal: 10,
      description: null,
    },
    terrain: {
      id: "t1",
      nom: "City de Bergevin",
      lat: 16.241,
      lng: -61.533,
      commune: "Pointe-à-Pitre",
      natureAcces: "libre",
      eclairage: "sur_demande",
      notes: null,
    },
    inscrits: 4,
  },
];

beforeEach(() => {
  localStorage.clear();
});

describe("cacheSeances", () => {
  it("renvoie null quand aucun cache n'est écrit", () => {
    expect(lireCacheSeances()).toBeNull();
  });

  it("relit ce qui a été écrit, avec un horodatage numérique", () => {
    const avant = Date.now();
    ecrireCacheSeances(ITEMS);
    const cache = lireCacheSeances();
    expect(cache?.seances).toEqual(ITEMS);
    expect(cache?.horodatage).toBeGreaterThanOrEqual(avant);
  });

  it("renvoie null (sans lever) si le JSON est corrompu", () => {
    localStorage.setItem("swe.cache.seances", "{ pas du json");
    expect(() => lireCacheSeances()).not.toThrow();
    expect(lireCacheSeances()).toBeNull();
  });

  it("renvoie null si la forme stockée n'a pas de tableau `seances`", () => {
    localStorage.setItem("swe.cache.seances", JSON.stringify({ seances: "oops" }));
    expect(lireCacheSeances()).toBeNull();
  });

  it("formate l'ancienneté de façon lisible", () => {
    const t = 1_700_000_000_000;
    expect(formatAnciennete(t, t)).toBe("à l'instant");
    expect(formatAnciennete(t, t + 30_000)).toBe("à l'instant");
    expect(formatAnciennete(t, t + 5 * 60_000)).toBe("il y a 5 min");
    expect(formatAnciennete(t, t + 3 * 3_600_000)).toBe("il y a 3 h");
    expect(formatAnciennete(t, t + 2 * 86_400_000)).toBe("il y a 2 j");
  });
});
