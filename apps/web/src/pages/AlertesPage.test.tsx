/**
 * Test RTL des réglages d'alertes (cœur du « Fait quand » P6.6 au niveau UI :
 * créer/supprimer une alerte depuis l'UI, modulo la session — voir P6.7).
 *
 * On MOCKE `api` (aucun réseau réel) et `MapView` (MapLibre/WebGL ne tourne pas
 * sous jsdom) : le mock rend un bouton « Choisir ce centre » qui appelle
 * `onPickCenter({lat,lng})` — simulation déterministe du clic sur la carte.
 *
 * Cas couverts :
 *   - LISTE + SUPPRESSION : `api.get` ⇒ 2 alertes affichées ; clic « Supprimer »
 *     ⇒ `api.del("/api/alertes/<id>")` 1× ⇒ l'alerte est retirée.
 *   - CRÉATION (centre via carte + rayon minutes) : pick centre + minutes 60 ⇒
 *     `api.post` 1× avec un payload `createAlerteSchema` VALIDE (centre+rayonMinutes:60).
 *   - CRÉATION commune-only : une commune, sans centre ⇒ POST valide (refine OK).
 *   - INVALIDE : ni centre+rayon ni commune ⇒ message (refine), aucun POST.
 *   - 401 : `api.post` rejette `Error("API 401")` ⇒ message « connecte-toi ».
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createAlerteSchema, COMMUNES_GUADELOUPE } from "@swe/shared";
import { AlertesPage } from "./AlertesPage.js";
import { api } from "../lib/api.js";

vi.mock("../lib/api.js", () => ({
  api: { get: vi.fn(), post: vi.fn(), del: vi.fn() },
}));
const mockGet = api.get as unknown as Mock;
const mockPost = api.post as unknown as Mock;
const mockDel = api.del as unknown as Mock;

// `MapView` mocké : un bouton qui simule le clic-carte en remontant un centre fixe.
const CENTRE = { lat: 16.24, lng: -61.53 };
vi.mock("../components/MapView.js", () => ({
  MapView: ({ onPickCenter }: { onPickCenter?: (c: typeof CENTRE) => void }) => (
    <button type="button" onClick={() => onPickCenter?.(CENTRE)}>
      Choisir ce centre
    </button>
  ),
}));

const COMMUNE = COMMUNES_GUADELOUPE[10]; // "Le Gosier"

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
  mockDel.mockReset();
});

describe("AlertesPage", () => {
  it("liste les alertes et supprime au clic (DELETE 1×, retirée de la liste)", async () => {
    mockGet.mockResolvedValue([
      { id: "a1", libelle: "Centre-ville", centreLat: 16.24, centreLng: -61.53, rayonKm: 10, communes: null },
      { id: "a2", libelle: null, centreLat: null, centreLng: null, rayonKm: null, communes: JSON.stringify([COMMUNE]) },
    ]);
    mockDel.mockResolvedValue({ ok: true });
    render(<AlertesPage />);

    // Les deux alertes sont affichées (libellé + zone).
    expect(await screen.findByText("Centre-ville")).toBeInTheDocument();
    expect(screen.getByText(/rayon ~10 km/)).toBeInTheDocument();
    // "Le Gosier" figure aussi en <option> ⇒ on cible le span de zone de l'alerte.
    expect(screen.getByText(COMMUNE, { selector: "span.alerte__zone" })).toBeInTheDocument();

    // Supprime la première : DELETE ciblé, 1×, puis disparition.
    const boutons = screen.getAllByRole("button", { name: "Supprimer" });
    fireEvent.click(boutons[0]!);

    await waitFor(() => expect(mockDel).toHaveBeenCalledTimes(1));
    expect(mockDel).toHaveBeenCalledWith("/api/alertes/a1");
    await waitFor(() =>
      expect(screen.queryByText("Centre-ville")).not.toBeInTheDocument(),
    );
  });

  it("crée une alerte : centre via carte + rayon minutes ⇒ POST payload zod valide", async () => {
    mockGet.mockResolvedValue([]);
    mockPost.mockResolvedValue({ id: "n1", libelle: null, centreLat: 16.24, centreLng: -61.53, rayonKm: 35, communes: null });
    render(<AlertesPage />);
    await screen.findByText("Aucune alerte pour le moment.");

    // Simule le clic-carte (centre) puis saisit 60 minutes.
    fireEvent.click(screen.getByRole("button", { name: "Choisir ce centre" }));
    fireEvent.change(screen.getByLabelText("Rayon (minutes)"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer l'alerte" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    const [chemin, payload] = mockPost.mock.calls[0]!;
    expect(chemin).toBe("/api/alertes");
    // Le payload est conforme au schéma PARTAGÉ (centre + rayonMinutes:60).
    expect(payload).toEqual({ centre: CENTRE, rayonMinutes: 60 });
    expect(createAlerteSchema.safeParse(payload).success).toBe(true);

    expect(await screen.findByText("Alerte créée.")).toBeInTheDocument();
  });

  it("crée une alerte commune-only (sans centre) ⇒ POST valide (refine accepte communes seules)", async () => {
    mockGet.mockResolvedValue([]);
    mockPost.mockResolvedValue({ id: "n2", libelle: null, centreLat: null, centreLng: null, rayonKm: null, communes: JSON.stringify([COMMUNE]) });
    render(<AlertesPage />);
    await screen.findByText("Aucune alerte pour le moment.");

    await userEvent.selectOptions(screen.getByLabelText(/Communes/), COMMUNE);
    fireEvent.click(screen.getByRole("button", { name: "Créer l'alerte" }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    const payload = mockPost.mock.calls[0]![1];
    expect(payload).toEqual({ communes: [COMMUNE] });
    expect(createAlerteSchema.safeParse(payload).success).toBe(true);
  });

  it("bloque une alerte sans zone (ni centre+rayon, ni commune) : message refine, aucun POST", async () => {
    mockGet.mockResolvedValue([]);
    render(<AlertesPage />);
    await screen.findByText("Aucune alerte pour le moment.");

    // Rien de renseigné ⇒ le refine zod doit rejeter.
    fireEvent.click(screen.getByRole("button", { name: "Créer l'alerte" }));

    const alerte = await screen.findByRole("alert");
    expect(within(alerte).getByText(/rayon autour d'un point.*communes/i)).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("affiche « connecte-toi » sur 401 à la création", async () => {
    mockGet.mockResolvedValue([]);
    mockPost.mockRejectedValue(new Error("API 401"));
    render(<AlertesPage />);
    await screen.findByText("Aucune alerte pour le moment.");

    fireEvent.click(screen.getByRole("button", { name: "Choisir ce centre" }));
    fireEvent.change(screen.getByLabelText("Rayon (minutes)"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Créer l'alerte" }));

    expect(await screen.findByText(/connecte-toi pour créer une alerte/i)).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});
