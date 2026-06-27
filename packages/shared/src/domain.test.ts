/**
 * Tests de la note globale de la carte joueur (style FIFA).
 *
 * POURQUOI ces cas (l'itération suivante n'a pas mon raisonnement) :
 * - `noteGlobale` est la règle de domaine la plus visible (le gros chiffre de la carte).
 *   On la verrouille tôt pour que toute régression du barème casse les tests.
 * - Cas nominaux choisis pour être vérifiables « à la main » via `to99` :
 *     · 5 axes à 5  → moyenne 5 → to99(5) = round(5/5*99) = 99  (plafond).
 *     · 5 axes à 3  → moyenne 3 → to99(3) = round(3/5*99) = 59  (cas intermédiaire,
 *       prouve l'arrondi : 59.4 → 59).
 * - Invariant métier explicite : le Fair-play n'entre PAS dans la note globale
 *   (CONTEXT.md › Note globale). `noteGlobale` ne lit que les 5 AXE_KEYS ;
 *   on le démontre en injectant un fair-play bas via une clé parasite : la note
 *   ne bouge pas, donc le fair-play est bien ignoré.
 */

import { describe, it, expect } from "vitest";
import {
  noteGlobale,
  to99,
  calibrationStatut,
  CALIBRATION_THRESHOLD,
  type AxeKey,
} from "./domain.js";

describe("noteGlobale", () => {
  it("plafonne à 99 quand les 5 axes valent 5", () => {
    const axes: Record<AxeKey, number> = {
      vitesse: 5,
      technique: 5,
      passe: 5,
      defense: 5,
      physique: 5,
    };
    expect(noteGlobale(axes)).toBe(99);
  });

  it("vaut to99(3) = 59 quand les 5 axes valent 3 (arrondi de 59.4)", () => {
    const axes: Record<AxeKey, number> = {
      vitesse: 3,
      technique: 3,
      passe: 3,
      defense: 3,
      physique: 3,
    };
    expect(to99(3)).toBe(59);
    expect(noteGlobale(axes)).toBe(59);
  });

  it("ignore le Fair-play : une clé parasite ne change pas la note", () => {
    const axes: Record<AxeKey, number> = {
      vitesse: 5,
      technique: 5,
      passe: 5,
      defense: 5,
      physique: 5,
    };
    // Un fair-play bas (clé hors des 5 axes) ne doit RIEN changer.
    const avecFairplayBas = { ...axes, fairplay: 1 } as Record<AxeKey, number>;
    expect(noteGlobale(avecFairplayBas)).toBe(99);
  });

  // POURQUOI ces deux cas limites : le code somme via `axes[k] ?? 0`, donc un axe
  // MANQUANT doit compter 0 (et non « être ignoré » : le diviseur reste 5 axes).
  // C'est subtil — sans test, une refonte qui ferait la moyenne des seuls axes
  // PRÉSENTS passerait inaperçue. On verrouille les deux bornes : objet vide → 0,
  // et un seul axe à 5 → moyenne 5/5 = 1 → to99(1) = 20.
  it("compte un axe absent comme 0 : objet vide → 0", () => {
    // Carte sans aucune note encore agrégée.
    expect(noteGlobale({} as Record<AxeKey, number>)).toBe(0);
  });

  it("compte un axe absent comme 0 : un seul axe à 5 → to99(1) = 20", () => {
    // Somme = 5, divisée par les 5 axes → moyenne 1 → to99(1) = 20.
    const partiel = { vitesse: 5 } as Record<AxeKey, number>;
    expect(noteGlobale(partiel)).toBe(20);
  });
});

/**
 * POURQUOI tester `to99` directement (et pas seulement via `noteGlobale`) :
 * c'est la brique d'arrondi du barème 1..5 → 0..99, réutilisée pour CHAQUE axe
 * affiché sur la carte. On verrouille ses 4 bornes vérifiables à la main :
 *   · 0 → 0       (plancher)
 *   · 5 → 99      (plafond exact, pas 100)
 *   · 1 → 20      (round(19.8) : prouve l'arrondi vers le haut)
 *   · 3 → 59      (round(59.4) : prouve l'arrondi vers le bas)
 */
describe("to99", () => {
  it("mappe le plancher : to99(0) = 0", () => {
    expect(to99(0)).toBe(0);
  });

  it("mappe le plafond : to99(5) = 99 (et non 100)", () => {
    expect(to99(5)).toBe(99);
  });

  it("arrondit 19.8 vers le haut : to99(1) = 20", () => {
    expect(to99(1)).toBe(20);
  });

  it("arrondit 59.4 vers le bas : to99(3) = 59", () => {
    expect(to99(3)).toBe(59);
  });
});

/**
 * POURQUOI tester `calibrationStatut` autour du seuil exact :
 * c'est la règle qui décide si une carte est encore proposée à la notation.
 * Le bug classique est un `>` au lieu d'un `>=` : on teste donc les DEUX côtés
 * immédiats du seuil (CALIBRATION_THRESHOLD = 3) → 2 = en_calibration, 3 = calibree.
 * On ancre aussi le test sur la constante pour qu'un changement de seuil reste cohérent.
 */
describe("calibrationStatut", () => {
  it("vaut 'en_calibration' juste sous le seuil (2 notes)", () => {
    expect(calibrationStatut(2)).toBe("en_calibration");
  });

  it("vaut 'calibree' pile au seuil (3 notes) — borne inclusive", () => {
    expect(CALIBRATION_THRESHOLD).toBe(3);
    expect(calibrationStatut(3)).toBe("calibree");
  });

  it("vaut 'en_calibration' à 0 note (carte neuve)", () => {
    expect(calibrationStatut(0)).toBe("en_calibration");
  });

  it("reste 'calibree' au-delà du seuil (4 notes)", () => {
    expect(calibrationStatut(4)).toBe("calibree");
  });
});
