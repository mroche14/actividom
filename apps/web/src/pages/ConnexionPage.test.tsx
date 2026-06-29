/**
 * Test RTL de la page de connexion (P1.4, voie e-mail + mot de passe).
 *
 * On MOCKE `../lib/auth.js` (aucun réseau) : `connexion`/`inscription` sont des
 * `vi.fn()` ; `AuthErreur` est une vraie classe (le composant fait `instanceof`
 * dessus pour mapper le statut HTTP → message FR). On mocke aussi `useNavigate`
 * pour prouver la redirection vers `/profil` au succès.
 *
 * On prouve : connexion réussie (appel avec les bons identifiants + redirection),
 * mauvais identifiants (401 ⇒ message dédié, pas de redirection), et bascule vers
 * l'inscription (champ « Nom » + appel à `inscription`).
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ConnexionPage } from "./ConnexionPage.js";
import { AuthErreur, connexion, inscription } from "../lib/auth.js";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (orig) => ({
  ...(await orig<typeof import("react-router-dom")>()),
  useNavigate: () => mockNavigate,
}));

vi.mock("../lib/auth.js", () => {
  class AuthErreur extends Error {
    constructor(
      public statut: number,
      message: string,
    ) {
      super(message);
    }
  }
  return { AuthErreur, connexion: vi.fn(), inscription: vi.fn() };
});

const mockConnexion = connexion as unknown as Mock;
const mockInscription = inscription as unknown as Mock;

function monter() {
  render(
    <MemoryRouter>
      <ConnexionPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ConnexionPage", () => {
  it("connecte avec les identifiants saisis puis redirige vers /profil", async () => {
    mockConnexion.mockResolvedValueOnce(undefined);
    monter();

    await userEvent.type(screen.getByLabelText("E-mail"), "ti.jo@test.gp");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "motdepasse8");
    await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(mockConnexion).toHaveBeenCalledWith("ti.jo@test.gp", "motdepasse8");
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/profil"));
  });

  it("affiche un message dédié sur identifiants incorrects (401) et ne redirige pas", async () => {
    mockConnexion.mockRejectedValueOnce(new AuthErreur(401, "Invalid"));
    monter();

    await userEvent.type(screen.getByLabelText("E-mail"), "ti.jo@test.gp");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "mauvaispass");
    await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /e-mail ou mot de passe incorrect/i,
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("bascule en inscription : champ Nom visible et appel à inscription", async () => {
    mockInscription.mockResolvedValueOnce(undefined);
    monter();

    // Bouton de bascule (en mode connexion il est intitulé « Créer un compte »).
    await userEvent.click(screen.getByRole("button", { name: "Créer un compte" }));

    const nom = screen.getByLabelText("Nom");
    await userEvent.type(nom, "Ti Jo");
    await userEvent.type(screen.getByLabelText("E-mail"), "ti.jo@test.gp");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "motdepasse8");
    await userEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(mockInscription).toHaveBeenCalledWith(
      "ti.jo@test.gp",
      "motdepasse8",
      "Ti Jo",
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/profil"));
  });
});
