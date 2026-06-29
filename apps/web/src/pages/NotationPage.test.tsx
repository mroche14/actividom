/**
 * Test RTL de l'écran de fin de séance (le « flux testé » de P6.4).
 *
 * `api` est mocké (aucun réseau). On monte la page sous un `<Route
 * path="/seances/:id/noter">` pour que `useParams` fournisse l'id de séance.
 *
 * Cas couverts :
 *   - LISTE : `api.get("/api/notes/a-noter/s1")` renvoie 2 présents ⇒ l'écran
 *     rend les 5 axes + le fair-play POUR CHAQUE joueur ;
 *   - SOUMISSION VALIDE (cœur) : régler les 5 axes + fair-play d'une cible et
 *     valider ⇒ `api.post` appelé 1× avec un payload `createNoteSchema` EXACT
 *     (`{ seanceId, cibleJoueurId, axes:{les 5}, fairPlay }`) ; succès simulé ⇒
 *     feedback « carte … mise à jour » + cible retirée ;
 *   - VIDE : a-noter ⇒ `[]` ⇒ message « personne à noter » ;
 *   - 401 : `api.post` rejette `Error("API 401")` ⇒ message « connecte-toi ».
 *
 * La chaîne réelle « noter → carte mise à jour » (recompute, bascule calibrée au
 * seuil) est prouvée côté API en P3.2 ; l'e2e authentifié réel est tracé en P6.7.
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createNoteSchema } from "@actividom/shared";
import { NotationPage } from "./NotationPage.js";
import { api } from "../lib/api.js";
import type { Inscrit } from "../lib/seances.js";

vi.mock("../lib/api.js", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
const mockGet = api.get as unknown as Mock;
const mockPost = api.post as unknown as Mock;

const A_NOTER: Inscrit[] = [
  { id: "j_a", pseudo: "Alice", avatarUrl: "https://ex.test/a.png" },
  { id: "j_b", pseudo: "Bob", avatarUrl: null },
];

function renderNotation() {
  return render(
    <MemoryRouter initialEntries={["/seances/s1/noter"]}>
      <Routes>
        <Route path="/seances/:id/noter" element={<NotationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Règle un curseur d'axe/fair-play (input range) à une valeur 1..5 donnée. */
function regler(label: RegExp, valeur: number) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: String(valeur) } });
}

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
});

describe("NotationPage", () => {
  it("rend les 5 axes + le fair-play pour chaque présent à noter", async () => {
    mockGet.mockResolvedValue(A_NOTER);
    renderNotation();

    // La page a interrogé l'API « à noter » avec l'id de l'URL.
    await screen.findByText("Alice");
    expect(mockGet).toHaveBeenCalledWith("/api/notes/a-noter/s1");
    expect(screen.getByText("Bob")).toBeInTheDocument();

    // 5 axes + fair-play présents UNE FOIS PAR JOUEUR (2 joueurs ⇒ 2 curseurs chacun).
    for (const axe of ["Vitesse", "Technique", "Passe", "Défense", "Physique"]) {
      expect(screen.getAllByLabelText(axe)).toHaveLength(2);
    }
    expect(screen.getAllByLabelText("Fair-play")).toHaveLength(2);
  });

  it("POST un payload createNoteSchema exact puis confirme la carte mise à jour", async () => {
    // Un seul présent : les requêtes par label sont sans ambiguïté.
    mockGet.mockResolvedValue([A_NOTER[0]]);
    mockPost.mockResolvedValue({ ok: true });
    renderNotation();

    const carte = within(await screen.findByRole("group")); // le <fieldset> de la cible
    await screen.findByText("Alice");

    // Réglages distincts pour prouver le mappage axe→clé (toutes les valeurs 1..5).
    regler(/^Vitesse$/, 5);
    regler(/^Technique$/, 4);
    regler(/^Passe$/, 3);
    regler(/^Défense$/, 2);
    regler(/^Physique$/, 1);
    regler(/^Fair-play$/, 4);

    fireEvent.click(carte.getByRole("button", { name: /Valider la note de Alice/ }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    const [chemin, payload] = mockPost.mock.calls[0] as [string, unknown];
    expect(chemin).toBe("/api/notes");
    expect(payload).toEqual({
      seanceId: "s1",
      cibleJoueurId: "j_a",
      axes: { vitesse: 5, technique: 4, passe: 3, defense: 2, physique: 1 },
      fairPlay: 4,
    });
    // Le payload envoyé est bien de la forme PARTAGÉE createNoteSchema.
    expect(createNoteSchema.safeParse(payload).success).toBe(true);

    // Feedback « carte mise à jour » + cible retirée (bouton de validation disparu).
    expect(await screen.findByText(/carte de Alice mise à jour/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Valider la note de Alice/ })).toBeNull();
  });

  it("affiche « personne à noter » quand la liste est vide", async () => {
    mockGet.mockResolvedValue([]);
    renderNotation();

    expect(await screen.findByText(/personne à noter/i)).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("affiche « connecte-toi » sur un 401 et garde la cible", async () => {
    mockGet.mockResolvedValue([A_NOTER[0]]);
    mockPost.mockRejectedValue(new Error("API 401"));
    renderNotation();

    fireEvent.click(await screen.findByRole("button", { name: /Valider la note de Alice/ }));

    expect(await screen.findByText(/connecte-toi pour noter/i)).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledTimes(1);
    // Échec ⇒ la cible reste proposée (pas de retrait).
    expect(screen.getByRole("button", { name: /Valider la note de Alice/ })).toBeInTheDocument();
  });
});
