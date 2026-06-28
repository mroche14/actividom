/**
 * Test RTL du formulaire de création de séance (cœur du « Fait quand » P6.3 au
 * niveau UI). Comme pour le terrain : `api` et `useNavigate` mockés, aucun réseau.
 * Spécificité : le `<select>` de terrain est peuplé par `api.get("/api/terrains")`,
 * donc on mocke aussi cette réponse.
 *
 * Cas :
 *   - VALIDE : `api.post` appelé 1× avec `{ terrainId, debut, joueurIdeal }` ;
 *     `debut` est converti en ISO 8601 UTC (`…Z`) ; succès ⇒ message + nav `/` ;
 *   - INVALIDE : `joueurIdeal` = 1 (< borne min 2) ⇒ erreur affichée ET aucun POST ;
 *   - 401 : `api.post` rejette `Error("API 401")` ⇒ message « connecte-toi ».
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CreerSeancePage } from "./CreerSeancePage.js";
import { api } from "../lib/api.js";
import type { Terrain } from "../lib/seances.js";

vi.mock("../lib/api.js", () => ({ api: { post: vi.fn(), get: vi.fn() } }));
const mockPost = api.post as unknown as Mock;
const mockGet = api.get as unknown as Mock;

const navigateMock = vi.fn();
vi.mock("react-router-dom", async (orig) => {
  const actual = await orig<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

// Heure locale saisie dans le `<input datetime-local>`. L'ISO attendu est calculé
// ICI avec la même conversion que la page (donc indépendant du fuseau de la CI).
const DEBUT_LOCAL = "2026-06-30T18:30";
const DEBUT_ISO = new Date(DEBUT_LOCAL).toISOString();

const TERRAINS: Terrain[] = [
  {
    id: "t1",
    nom: "City de Bergevin",
    lat: 16.241,
    lng: -61.533,
    commune: "Pointe-à-Pitre",
    natureAcces: "libre",
    eclairage: "sur_demande",
    notes: null,
  },
];

function renderForm() {
  return render(
    <MemoryRouter>
      <CreerSeancePage />
    </MemoryRouter>,
  );
}

/** Sélectionne le terrain chargé et saisit une date/heure valide. */
async function choisirTerrainEtDate() {
  // Attend que l'option issue de `api.get` apparaisse (select peuplé depuis l'API).
  // Timeout porté à 4000 ms (défaut TL = 1 s) : sous run parallèle (jsdom+maplibre)
  // le peuplement asynchrone peut dépasser 1 s sans qu'il y ait de bug applicatif.
  await screen.findByRole("option", { name: /City de Bergevin/ }, { timeout: 4000 });
  fireEvent.change(screen.getByLabelText("Terrain"), { target: { value: "t1" } });
  fireEvent.change(screen.getByLabelText("Date et heure"), {
    target: { value: DEBUT_LOCAL },
  });
}

beforeEach(() => {
  mockPost.mockReset();
  mockGet.mockReset();
  navigateMock.mockReset();
  mockGet.mockResolvedValue(TERRAINS);
});

describe("CreerSeancePage", () => {
  it("valide avec zod puis POST le payload attendu (debut ISO) et navigue", async () => {
    mockPost.mockResolvedValue({ id: "s1" });
    renderForm();

    await choisirTerrainEtDate();
    fireEvent.change(screen.getByLabelText(/Nombre idéal de joueurs/), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Créer la séance" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(mockPost).toHaveBeenCalledWith("/api/seances", {
      terrainId: "t1",
      debut: DEBUT_ISO,
      joueurIdeal: 10,
    });
    // `debut` est bien un instant ISO 8601 UTC (terminé par « Z »).
    const [, payload] = mockPost.mock.calls[0] as [string, { debut: string }];
    expect(payload.debut).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);

    expect(
      await screen.findByText("Séance créée.", undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(navigateMock).toHaveBeenCalledWith("/");
  });

  it("bloque sur joueurIdeal hors borne : erreur affichée, aucun POST", async () => {
    renderForm();

    await choisirTerrainEtDate();
    // 1 < borne minimale (2) ⇒ rejeté par le schéma zod partagé.
    fireEvent.change(screen.getByLabelText(/Nombre idéal de joueurs/), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Créer la séance" }));

    expect(await screen.findByRole("alert", undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("affiche un message « connecte-toi » sur 401", async () => {
    mockPost.mockRejectedValue(new Error("API 401"));
    renderForm();

    await choisirTerrainEtDate();
    fireEvent.click(screen.getByRole("button", { name: "Créer la séance" }));

    expect(
      await screen.findByText(/connecte-toi pour créer une séance/i, undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
