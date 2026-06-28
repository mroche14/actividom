/**
 * Test du hook `useGeolocation` — preuve directe (niveau unité) que l'« appel
 * fonctionnel » de la géoloc passe par le plugin **Capacitor Geolocation**.
 *
 * On MOCKE `@capacitor/geolocation` : `getCurrentPosition` est piloté par test.
 * On monte un composant-sonde qui rend la position renvoyée par le hook puis on
 * prouve deux choses :
 *   - position renvoyée par le plugin ⇒ le hook la mappe en `{ lat, lng }` ;
 *   - plugin qui rejette (refus / capteur absent) ⇒ le hook reste à `null`
 *     (repli propre, jamais bloquant).
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import { Geolocation } from "@capacitor/geolocation";
import { useGeolocation } from "./useGeolocation.js";

vi.mock("@capacitor/geolocation", () => ({
  Geolocation: { getCurrentPosition: vi.fn() },
}));
const mockGeo = Geolocation.getCurrentPosition as unknown as Mock;

/** Sonde : rend la position du hook (ou « aucune » tant qu'elle est `null`). */
function Sonde() {
  const p = useGeolocation();
  return <span data-testid="pos">{p ? `${p.lat},${p.lng}` : "aucune"}</span>;
}

beforeEach(() => {
  mockGeo.mockReset();
});

describe("useGeolocation", () => {
  it("mappe la position du plugin Capacitor en { lat, lng }", async () => {
    mockGeo.mockResolvedValue({ coords: { latitude: 16.24, longitude: -61.53 } });
    render(<Sonde />);

    expect(await screen.findByText("16.24,-61.53")).toBeInTheDocument();
    // Le hook a bien interrogé le plugin (et non `navigator.geolocation`).
    expect(mockGeo).toHaveBeenCalledTimes(1);
  });

  it("reste à null si le plugin rejette (refus / position indisponible)", async () => {
    mockGeo.mockRejectedValue(new Error("denied"));
    render(<Sonde />);

    // La sonde reste sur « aucune » : aucune exception ne remonte, repli propre.
    expect(await screen.findByTestId("pos")).toHaveTextContent("aucune");
    expect(mockGeo).toHaveBeenCalledTimes(1);
  });
});
