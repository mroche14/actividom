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
import { Camera } from "@capacitor/camera";
import { CreerTerrainPage } from "./CreerTerrainPage.js";
import { api } from "../lib/api.js";

vi.mock("../lib/api.js", () => ({ api: { post: vi.fn(), get: vi.fn() } }));
const mockPost = api.post as unknown as Mock;

// Plugin Capacitor Camera mocké : `getPhoto` est piloté par test (aucun capteur
// réel). On conserve les enums utilisés par la page (valeurs string réelles du
// plugin) pour pouvoir asserter le payload `getPhoto`.
vi.mock("@capacitor/camera", () => ({
  Camera: { getPhoto: vi.fn() },
  CameraResultType: { DataUrl: "dataUrl" },
  CameraSource: { Camera: "CAMERA" },
}));
const mockGetPhoto = Camera.getPhoto as unknown as Mock;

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
  mockGetPhoto.mockReset();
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

  // --- P8.2 : capture photo via le plugin Capacitor Camera -----------------------

  it("capture une photo (Camera.getPhoto) et affiche l'aperçu (DataUrl)", async () => {
    const dataUrl = "data:image/jpeg;base64,/9j/TERRAIN";
    mockGetPhoto.mockResolvedValue({ dataUrl });
    renderForm();

    // Aucun aperçu avant capture.
    expect(screen.queryByAltText(/aperçu de la photo/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /prendre une photo du terrain/i }));

    // L'aperçu (img) s'affiche avec le DataUrl renvoyé par le plugin.
    const apercu = await screen.findByAltText(/aperçu de la photo du terrain/i);
    expect(apercu).toHaveAttribute("src", dataUrl);

    // Le plugin a été appelé pour CAPTURER (source caméra) en DataUrl.
    expect(mockGetPhoto).toHaveBeenCalledTimes(1);
    expect(mockGetPhoto).toHaveBeenCalledWith(
      expect.objectContaining({ resultType: "dataUrl", source: "CAMERA" }),
    );

    // Capture/aperçu UNIQUEMENT : aucune persistance (pas de POST déclenché).
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("capture annulée / refusée : message non bloquant, pas d'aperçu", async () => {
    mockGetPhoto.mockRejectedValue(new Error("User cancelled photos app"));
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: /prendre une photo du terrain/i }));

    expect(await screen.findByText(/photo non capturée/i)).toBeInTheDocument();
    expect(screen.queryByAltText(/aperçu de la photo/i)).not.toBeInTheDocument();
  });
});
