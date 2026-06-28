/**
 * Test RTL du formulaire de création de terrain (cœur du « Fait quand » P6.3 au
 * niveau UI : création end-to-end depuis l'UI, modulo la session — voir P6.7).
 *
 * On MOCKE `api` (aucun réseau réel) et `useNavigate` (capture de la redirection
 * de succès). Trois cas par formulaire :
 *   - VALIDE : `api.post` est appelé 1× avec le payload zod attendu (forme +
 *     types : `coord:{lat,lng}` objet), puis succès (message + navigation `/`) ;
 *   - INVALIDE : nom 1 caractère + lat 999 ⇒ erreurs affichées ET `api.post`
 *     JAMAIS appelé (la validation zod PARTAGÉE bloque avant l'envoi) ;
 *   - 401 : `api.post` rejette `Error("API 401")` ⇒ message « connecte-toi ».
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CreerTerrainPage } from "./CreerTerrainPage.js";
import { api } from "../lib/api.js";

vi.mock("../lib/api.js", () => ({ api: { post: vi.fn(), get: vi.fn() } }));
const mockPost = api.post as unknown as Mock;

// `useNavigate` mocké : on capture la cible de la redirection de succès sans
// monter d'autre page (le reste de react-router-dom reste réel).
const navigateMock = vi.fn();
vi.mock("react-router-dom", async (orig) => {
  const actual = await orig<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

function renderForm() {
  return render(
    <MemoryRouter>
      <CreerTerrainPage />
    </MemoryRouter>,
  );
}

/** Remplit le formulaire avec des valeurs valides (commune/notes laissées vides). */
function remplirValide() {
  fireEvent.change(screen.getByLabelText("Nom du terrain"), {
    target: { value: "City de Bergevin" },
  });
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "16.24" } });
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-61.53" } });
}

beforeEach(() => {
  mockPost.mockReset();
  navigateMock.mockReset();
});

describe("CreerTerrainPage", () => {
  it("valide avec zod puis POST le payload attendu et navigue au succès", async () => {
    mockPost.mockResolvedValue({ id: "t1" });
    renderForm();

    remplirValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer le terrain" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    // Payload zod : `coord` est un OBJET {lat,lng} numérique, defaults appliqués.
    expect(mockPost).toHaveBeenCalledWith("/api/terrains", {
      nom: "City de Bergevin",
      coord: { lat: 16.24, lng: -61.53 },
      natureAcces: "libre",
      eclairage: "sans",
    });

    // Succès : message + redirection vers la liste.
    expect(await screen.findByText("Terrain créé.")).toBeInTheDocument();
    expect(navigateMock).toHaveBeenCalledWith("/");
  });

  it("bloque sur données invalides : erreurs affichées, aucun POST", async () => {
    renderForm();

    // nom trop court (1 < 2) + latitude hors borne (999 > 90).
    fireEvent.change(screen.getByLabelText("Nom du terrain"), { target: { value: "A" } });
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "999" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-61.53" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer le terrain" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it("affiche un message « connecte-toi » sur 401", async () => {
    mockPost.mockRejectedValue(new Error("API 401"));
    renderForm();

    remplirValide();
    fireEvent.click(screen.getByRole("button", { name: "Créer le terrain" }));

    expect(await screen.findByText(/connecte-toi pour créer un terrain/i)).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
