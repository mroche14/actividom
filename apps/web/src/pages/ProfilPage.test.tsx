/**
 * Test RTL du profil joueur (cœur du « Fait quand » P6.5 : « la carte reflète
 * l'API »).
 *
 * On MOCKE `api.get` / `api.post` (aucun réseau réel). `api.get` route par chemin :
 *   - `/api/auth/get-session` ⇒ la session (résolution de « moi ») ou `null` ;
 *   - `/api/joueurs/:id/carte` ⇒ la carte courante.
 * On prouve que `PlayerCard` rend les valeurs VENUES de l'API (note globale, les 5
 * axes, fair-play, badge de calibration), que la carte provisoire mappe `null`→0,
 * que le bouton de réévaluation appelle le POST puis re-fetch (la carte repasse en
 * calibration), et que sans session on invite à se connecter.
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ProfilPage } from "./ProfilPage.js";
import { api } from "../lib/api.js";

vi.mock("../lib/api.js", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
const mockGet = api.get as unknown as Mock;
const mockPost = api.post as unknown as Mock;

const SESSION = { user: { id: "j1", name: "Ti Jo" } };

const CARTE_CALIBREE = {
  joueurId: "j1",
  vitesse: 82,
  technique: 80,
  passe: 76,
  defense: 70,
  physique: 74,
  fairPlay: 90,
  noteGlobale: 78,
  nbNotes: 5,
  statut: "calibree" as const,
  reevaluationDemandee: false,
};

const CARTE_PROVISOIRE = {
  joueurId: "j1",
  vitesse: null,
  technique: null,
  passe: null,
  defense: null,
  physique: null,
  fairPlay: null,
  noteGlobale: null,
  nbNotes: 0,
  statut: "en_calibration" as const,
  reevaluationDemandee: false,
};

/** Route `api.get` par chemin : session fixe + carte courante (réassignable). */
function monterAvec(session: unknown, carteInitiale: unknown) {
  let carte = carteInitiale;
  mockGet.mockImplementation((path: string) => {
    if (path === "/api/auth/get-session") return Promise.resolve(session);
    if (path === "/api/joueurs/j1/carte") return Promise.resolve(carte);
    return Promise.reject(new Error("API 404"));
  });
  render(
    <MemoryRouter>
      <ProfilPage />
    </MemoryRouter>,
  );
  return { setCarte: (c: unknown) => (carte = c) };
}

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
});

describe("ProfilPage", () => {
  it("reflète une carte calibrée venue de l'API (note, axes, fair-play, pas de badge)", async () => {
    monterAvec(SESSION, CARTE_CALIBREE);

    // Pseudo issu de la session (l'endpoint carte ne porte pas le pseudo).
    expect(await screen.findByText("Ti Jo")).toBeInTheDocument();
    // La carte a bien été demandée pour l'id de session.
    expect(mockGet).toHaveBeenCalledWith("/api/joueurs/j1/carte");

    // Note globale + 5 axes + fair-play, tels que renvoyés par l'API.
    expect(screen.getByText("78")).toBeInTheDocument();
    expect(screen.getByText("82")).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText("76")).toBeInTheDocument();
    expect(screen.getByText("70")).toBeInTheDocument();
    expect(screen.getByText("74")).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();

    // Carte calibrée ⇒ aucun badge « EN CALIBRATION ».
    expect(screen.queryByText("EN CALIBRATION")).not.toBeInTheDocument();
  });

  it("mappe une carte provisoire null→0 et affiche le badge de calibration", async () => {
    monterAvec(SESSION, CARTE_PROVISOIRE);

    expect(await screen.findByText("EN CALIBRATION")).toBeInTheDocument();
    // Note globale ET les 5 axes valent 0 (les `null` mappés) ⇒ six « 0 ».
    expect(screen.getAllByText("0")).toHaveLength(6);
    // Libellé « carte provisoire » (nbNotes 0).
    expect(screen.getByText(/provisoire/i)).toBeInTheDocument();
    // Pas de bouton de réévaluation tant que non calibré.
    expect(screen.queryByRole("button", { name: /réévaluer/i })).not.toBeInTheDocument();
  });

  it("demande la réévaluation puis re-fetch la carte (repasse en calibration)", async () => {
    const ctx = monterAvec(SESSION, CARTE_CALIBREE);
    mockPost.mockResolvedValue({ ok: true });

    const bouton = await screen.findByRole("button", { name: /réévaluer/i });
    // Le backend rouvre la calibration : le prochain GET carte la voit provisoire.
    ctx.setCarte({ ...CARTE_PROVISOIRE, nbNotes: 5 });
    await userEvent.click(bouton);

    // Le POST de réévaluation a été appelé exactement une fois.
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith("/api/joueurs/me/reevaluation", {});

    // Re-fetch reflété : message de succès + badge « EN CALIBRATION » réapparu.
    expect(await screen.findByText(/réévaluation demandée/i)).toBeInTheDocument();
    expect(screen.getByText("EN CALIBRATION")).toBeInTheDocument();
  });

  it("invite à se connecter quand le POST de réévaluation renvoie 401", async () => {
    monterAvec(SESSION, CARTE_CALIBREE);
    mockPost.mockRejectedValue(new Error("API 401"));

    const bouton = await screen.findByRole("button", { name: /réévaluer/i });
    await userEvent.click(bouton);

    expect(await screen.findByText(/connecte-toi/i)).toBeInTheDocument();
  });

  it("invite à se connecter quand il n'y a pas de session", async () => {
    monterAvec(null, CARTE_CALIBREE);

    expect(await screen.findByText(/connecte-toi pour voir ta carte/i)).toBeInTheDocument();
    // Pas de carte chargée sans identité.
    expect(mockGet).not.toHaveBeenCalledWith("/api/joueurs/j1/carte");
  });
});
