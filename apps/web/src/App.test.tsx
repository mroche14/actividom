/**
 * Test de navigation (le « Fait quand » de P6.1) : prouve que TOUTES les pages
 * de l'app sont atteignables. On monte l'app sous `<MemoryRouter>` puis, pour
 * chaque page, on navigue (clic sur le lien de nav avec `userEvent`, ou
 * `initialEntries` pour les routes paramétrées/404) et on asserte que le titre
 * `<h1>` identifiant de la page apparaît.
 *
 * `MapView` est mocké : MapLibre/WebGL ne tourne pas sous jsdom.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.js";
import { api } from "./lib/api.js";

vi.mock("./components/MapView.js", () => ({
  MapView: () => <div data-testid="map" />,
}));

// Les pages liste/détail (P6.2) appellent `api.get`. Pour ce test de NAVIGATION,
// on neutralise l'API : un `get` qui ne se résout jamais ⇒ les pages restent en
// état « chargement » de façon déterministe (aucun réseau, aucun warning `act`).
vi.mock("./lib/api.js", () => ({
  api: { get: vi.fn(() => new Promise(() => {})) },
}));

function renderApp(initialEntries: string[] = ["/"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>,
  );
}

/** Heading `<h1>` courant (la page montée par le routeur). */
function heading(name: RegExp) {
  return screen.getByRole("heading", { level: 1, name });
}

describe("navigation entre les pages", () => {
  it("affiche la liste des séances (et la carte) à la racine", () => {
    renderApp(["/"]);
    expect(heading(/séances près de toi/i)).toBeInTheDocument();
    expect(screen.getByTestId("map")).toBeInTheDocument();
  });

  it("atteint chaque page via la barre de navigation", async () => {
    const user = userEvent.setup();
    renderApp(["/"]);

    // Les deux pages de création s'atteignent via le FAB central « Créer », qui
    // ouvre un menu d'actions (nav à onglets en bas, cf. Layout).
    await user.click(screen.getByRole("button", { name: "Créer" }));
    await user.click(screen.getByRole("link", { name: "Créer une séance" }));
    expect(heading(/créer une séance/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Créer" }));
    await user.click(screen.getByRole("link", { name: "Créer un terrain" }));
    expect(heading(/créer un terrain/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Profil" }));
    expect(heading(/mon profil/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Alertes" }));
    expect(heading(/réglages d'alertes/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Séances" }));
    expect(heading(/séances près de toi/i)).toBeInTheDocument();
  });

  it("monte le détail d'une séance et interroge l'API avec l'id de l'URL", () => {
    renderApp(["/seances/abc123"]);
    expect(heading(/détail de la séance/i)).toBeInTheDocument();
    // L'id de l'URL pilote bien l'appel API (le rendu réel des données est
    // couvert par SeanceDetailPage.test.tsx, qui mocke la réponse).
    expect(api.get).toHaveBeenCalledWith("/api/seances/abc123");
  });

  it("affiche une page 404 pour une route inconnue", () => {
    renderApp(["/route/inexistante"]);
    expect(heading(/page introuvable/i)).toBeInTheDocument();
  });
});
