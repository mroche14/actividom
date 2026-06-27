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
import { noteGlobale, to99, type AxeKey } from "./domain.js";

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
});
