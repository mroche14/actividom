/**
 * Test RTL de la liste des séances (cœur du « Fait quand » P6.2 : « données
 * réelles affichées depuis l'API »).
 *
 * On MOCKE `api.get` pour renvoyer des séances connues, `MapView` (MapLibre ne
 * tourne pas sous jsdom) et le plugin **Capacitor Geolocation** (position fixe
 * via `getCurrentPosition`). On monte la page sous `<MemoryRouter>` puis on
 * prouve que JAUGE, ÉCLAIRAGE et DISTANCE
 * s'affichent À PARTIR de ces données — donc consommées de l'API, pas en dur :
 *   - éclairage : le LIBELLÉ FR dérive de `terrain.eclairage` (deux valeurs
 *     distinctes ⇒ deux libellés distincts) ;
 *   - jauge : `inscrits / joueurIdeal`, et `inscrits` seuls quand `joueurIdeal`
 *     est `null` (les deux branches) ;
 *   - distance : `haversineKm(position, terrain)` arrondie (calculée ICI avec la
 *     même fonction du domaine ⇒ aucune valeur magique) ;
 *   - chaque item pointe vers `/seances/:id` et les séances sont passées au
 *     `MapView` (data-count).
 */
import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { haversineKm } from "@actividom/shared";
import { Geolocation } from "@capacitor/geolocation";
import { SeancesListPage } from "./SeancesListPage.js";
import { api } from "../lib/api.js";
import { ecrireCacheSeances, lireCacheSeances } from "../lib/cacheSeances.js";
import type { SeanceListItem } from "../lib/seances.js";

// `api.get` est remplacé par un mock : aucun appel réseau réel.
vi.mock("../lib/api.js", () => ({ api: { get: vi.fn() } }));
const mockGet = api.get as unknown as Mock;

// Plugin Capacitor Geolocation mocké : `getCurrentPosition` est piloté par test
// (résout une position fixe, ou rejette pour simuler un refus). Le hook
// `useGeolocation` passe désormais par CE plugin (web ET natif), plus par
// `navigator.geolocation` directement.
vi.mock("@capacitor/geolocation", () => ({
  Geolocation: { getCurrentPosition: vi.fn() },
}));
const mockGeo = Geolocation.getCurrentPosition as unknown as Mock;

// `MapView` mocké : rend un marqueur par séance reçue (pour prouver le câblage).
vi.mock("../components/MapView.js", () => ({
  MapView: ({ seances }: { seances?: Array<{ id: string; nom: string }> }) => (
    <div data-testid="map" data-count={seances?.length ?? 0}>
      {seances?.map((s) => (
        <span key={s.id} data-testid="marker">
          {s.nom}
        </span>
      ))}
    </div>
  ),
}));

const POSITION = { latitude: 16.0, longitude: -61.5 };
const HEURE = 3_600_000;

const ITEMS: SeanceListItem[] = [
  {
    seance: {
      id: "s1",
      terrainId: "t1",
      organisateurJoueurId: "o1",
      debut: Date.now() + 48 * HEURE,
      joueurIdeal: 10,
      description: null,
    },
    terrain: {
      id: "t1",
      nom: "City de Bergevin",
      lat: 16.241,
      lng: -61.533,
      commune: "Pointe-à-Pitre",
      natureAcces: "libre",
      eclairage: "sur_demande",
      notes: null,
    },
    inscrits: 4,
  },
  {
    seance: {
      id: "s2",
      terrainId: "t2",
      organisateurJoueurId: "o2",
      debut: Date.now() + 72 * HEURE,
      joueurIdeal: null,
      description: null,
    },
    terrain: {
      id: "t2",
      nom: "Stade Municipal",
      lat: 16.005,
      lng: -61.728,
      commune: "Basse-Terre",
      natureAcces: "sur_accord",
      eclairage: "sans",
      notes: null,
    },
    inscrits: 3,
  },
];

/** Pilote le plugin Geolocation : résout `POSITION`, ou rejette (refus/absence). */
function mockGeolocation(present: boolean) {
  if (present) {
    mockGeo.mockResolvedValue({ coords: POSITION });
  } else {
    // Permission refusée / position indisponible : le plugin rejette.
    mockGeo.mockRejectedValue(new Error("location unavailable"));
  }
}

function renderListe() {
  return render(
    <MemoryRouter>
      <SeancesListPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockGet.mockReset();
  mockGeo.mockReset();
  mockGeolocation(true);
  // Cache applicatif (P7.3) persisté en localStorage : on repart d'un cache vide
  // pour que chaque cas soit déterministe (sinon une liste d'un test précédent
  // ferait basculer un autre test en mode « hors-ligne »).
  localStorage.clear();
});

describe("SeancesListPage", () => {
  it("affiche jauge, éclairage et distance depuis l'API mockée", async () => {
    mockGet.mockResolvedValue(ITEMS);
    renderListe();

    // Attend le chargement : l'item 1 (lien vers son détail) apparaît.
    const lien = await screen.findByRole("link", { name: "City de Bergevin" });
    expect(lien).toHaveAttribute("href", "/seances/s1");

    // La page a bien interrogé l'API (pas de données en dur).
    expect(mockGet).toHaveBeenCalledWith("/api/seances");

    // ÉCLAIRAGE : libellé FR dérivé de `terrain.eclairage` (2 valeurs distinctes).
    expect(screen.getByText("éclairage sur demande")).toBeInTheDocument();
    expect(screen.getByText("sans éclairage")).toBeInTheDocument();

    // JAUGE : `inscrits / idéal` ET branche `inscrits` seuls (idéal null).
    expect(screen.getByText("4 / 10 joueurs")).toBeInTheDocument();
    expect(screen.getByText("3 inscrits")).toBeInTheDocument();

    // DISTANCE : haversine(position, terrain) arrondie — calculée ici de la même
    // façon que la page, donc impossible à « deviner » en dur.
    const km1 = Math.round(
      haversineKm({ lat: POSITION.latitude, lng: POSITION.longitude }, { lat: 16.241, lng: -61.533 }),
    );
    // La distance arrive après résolution de `getCurrentPosition` (promesse) ⇒ findByText.
    expect(await screen.findByText(`à ~${km1} km`)).toBeInTheDocument();

    // Les séances réelles sont passées au MapView (un marqueur par séance).
    expect(screen.getByTestId("map")).toHaveAttribute("data-count", "2");
    expect(screen.getAllByTestId("marker")).toHaveLength(2);
  });

  it("masque la distance quand la géoloc est indisponible", async () => {
    mockGeolocation(false);
    mockGet.mockResolvedValue(ITEMS);
    renderListe();

    await screen.findByRole("link", { name: "City de Bergevin" });
    // La jauge reste, mais aucune distance n'est rendue.
    expect(screen.getByText("4 / 10 joueurs")).toBeInTheDocument();
    expect(screen.queryByText(/à ~\d+ km/)).not.toBeInTheDocument();
  });

  it("affiche un message quand aucune séance n'est à venir", async () => {
    mockGet.mockResolvedValue([]);
    renderListe();
    expect(await screen.findByText(/aucune séance à venir/i)).toBeInTheDocument();
  });

  it("affiche une erreur si l'API échoue", async () => {
    mockGet.mockRejectedValue(new Error("API 500"));
    renderListe();
    expect(await screen.findByRole("alert")).toHaveTextContent(/impossible de charger/i);
  });

  // --- P7.3 : cache offline des données lues ------------------------------------

  it("met en cache la liste reçue en ligne (localStorage)", async () => {
    mockGet.mockResolvedValue(ITEMS);
    renderListe();

    // La liste fraîche s'affiche…
    await screen.findByRole("link", { name: "City de Bergevin" });
    // …ET elle a été persistée pour une lecture hors-ligne ultérieure.
    const cache = lireCacheSeances();
    expect(cache).not.toBeNull();
    expect(cache?.seances).toEqual(ITEMS);
    expect(typeof cache?.horodatage).toBe("number");
    // En ligne : aucun indicateur hors-ligne.
    expect(screen.queryByText(/hors-ligne/i)).not.toBeInTheDocument();
  });

  it("hors-ligne : affiche la dernière liste connue + indicateur (cœur P7.3)", async () => {
    // Pré-seed du cache (comme si une visite en ligne l'avait écrit auparavant).
    ecrireCacheSeances(ITEMS);
    // Puis le réseau tombe : le `fetch` rejette (offline / mauvaise couverture).
    mockGet.mockRejectedValue(new Error("Failed to fetch"));
    renderListe();

    // La dernière liste connue s'affiche malgré l'échec réseau (les deux terrains).
    expect(await screen.findByRole("link", { name: "City de Bergevin" })).toHaveAttribute(
      "href",
      "/seances/s1",
    );
    expect(screen.getByRole("link", { name: "Stade Municipal" })).toBeInTheDocument();

    // L'indicateur « hors-ligne / dernière liste connue » est présent.
    const indic = screen.getByText(/hors-ligne/i);
    expect(indic).toHaveTextContent(/dernière liste connue/i);

    // Les séances en cache sont aussi passées au MapView.
    expect(screen.getByTestId("map")).toHaveAttribute("data-count", "2");

    // Pas de message d'erreur quand on a un repli exploitable.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hors-ligne sans cache : message d'erreur, pas de crash", async () => {
    // Cache vide (localStorage.clear() en beforeEach) + réseau qui rejette.
    expect(lireCacheSeances()).toBeNull();
    mockGet.mockRejectedValue(new Error("Failed to fetch"));
    renderListe();

    expect(await screen.findByRole("alert")).toHaveTextContent(/impossible de charger/i);
    // Aucun indicateur hors-ligne (rien à montrer).
    expect(screen.queryByText(/dernière liste connue/i)).not.toBeInTheDocument();
  });
});
