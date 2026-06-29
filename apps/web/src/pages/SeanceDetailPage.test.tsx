/**
 * Test RTL du détail d'une séance (cœur du « Fait quand » P6.2).
 *
 * `api.get` est mocké pour renvoyer un détail connu ; le plugin **Capacitor
 * Geolocation** (`getCurrentPosition`) fournit une position fixe. On monte la
 * page sous un `<Route path="/seances/:id">`
 * (pour que `useParams` fournisse l'id) et on prouve que ÉCLAIRAGE, JAUGE,
 * INSCRITS et DISTANCE s'affichent depuis ces données. On couvre aussi le 404
 * (séance introuvable) et l'erreur réseau.
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { haversineKm } from "@actividom/shared";
import { Geolocation } from "@capacitor/geolocation";
import { SeanceDetailPage } from "./SeanceDetailPage.js";
import { api } from "../lib/api.js";
import type { SeanceDetail } from "../lib/seances.js";

vi.mock("../lib/api.js", () => ({ api: { get: vi.fn() } }));
const mockGet = api.get as unknown as Mock;

// Plugin Capacitor Geolocation mocké (le hook `useGeolocation` passe par lui).
vi.mock("@capacitor/geolocation", () => ({
  Geolocation: { getCurrentPosition: vi.fn() },
}));
const mockGeo = Geolocation.getCurrentPosition as unknown as Mock;

const POSITION = { latitude: 16.0, longitude: -61.5 };

const DETAIL: SeanceDetail = {
  seance: {
    id: "s1",
    terrainId: "t1",
    organisateurJoueurId: "o1",
    debut: Date.now() + 24 * 3_600_000,
    joueurIdeal: 10,
    description: null,
  },
  terrain: {
    id: "t1",
    nom: "City de Bergevin",
    lat: 16.241,
    lng: -61.533,
    commune: "Pointe-à-Pitre",
    natureAcces: "sur_accord",
    eclairage: "libre",
    notes: null,
  },
  inscrits: [
    { id: "j_a", pseudo: "Alice", avatarUrl: "https://ex.test/a.png" },
    { id: "j_b", pseudo: "Bob", avatarUrl: null },
  ],
  jauge: { inscrits: 2, ideal: 10 },
};

function mockGeolocation() {
  mockGeo.mockResolvedValue({ coords: POSITION });
}

function renderDetail(id = "s1") {
  return render(
    <MemoryRouter initialEntries={[`/seances/${id}`]}>
      <Routes>
        <Route path="/seances/:id" element={<SeanceDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockGet.mockReset();
  mockGeo.mockReset();
  mockGeolocation();
});

describe("SeanceDetailPage", () => {
  it("affiche terrain, éclairage, jauge, inscrits et distance depuis l'API mockée", async () => {
    mockGet.mockResolvedValue(DETAIL);
    renderDetail("s1");

    // Attend le chargement : le terrain apparaît (titre).
    expect(await screen.findByRole("heading", { name: "City de Bergevin" })).toBeInTheDocument();
    // La page a bien interrogé l'API avec l'id de l'URL.
    expect(mockGet).toHaveBeenCalledWith("/api/seances/s1");

    // TERRAIN : commune + éclairage (libellé FR) + nature d'accès (libellé FR).
    expect(screen.getByText("Pointe-à-Pitre")).toBeInTheDocument();
    expect(screen.getByText("éclairage libre")).toBeInTheDocument();
    expect(screen.getByText("accès sur accord")).toBeInTheDocument();

    // JAUGE : `jauge.inscrits / jauge.ideal`.
    expect(screen.getByText("2 / 10 joueurs")).toBeInTheDocument();

    // INSCRITS : pseudos depuis l'API.
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();

    // DISTANCE : haversine(position, terrain) arrondie (calculée ici à l'identique).
    const km = Math.round(
      haversineKm({ lat: POSITION.latitude, lng: POSITION.longitude }, { lat: 16.241, lng: -61.533 }),
    );
    // La distance arrive après résolution de `getCurrentPosition` (promesse) ⇒ findByText.
    expect(await screen.findByText(`à ~${km} km`)).toBeInTheDocument();
  });

  it("affiche « introuvable » sur un 404", async () => {
    mockGet.mockRejectedValue(new Error("API 404"));
    renderDetail("inconnu");
    expect(await screen.findByRole("heading", { name: /introuvable/i })).toBeInTheDocument();
  });

  it("affiche une erreur sur un échec réseau", async () => {
    mockGet.mockRejectedValue(new Error("API 500"));
    renderDetail("s1");
    expect(await screen.findByRole("alert")).toHaveTextContent(/impossible de charger/i);
  });
});
