import { MapView } from "../components/MapView.js";
import type { SeanceMarker } from "../lib/map.js";

// Séances MOCK (coords Guadeloupe, dont une « active ») — artefact de vérif P5.3.
// Le câblage sur le vrai `GET /api/seances` + l'affichage de la liste (jauge,
// éclairage, distance) sont le contenu réel de P6.2 ; ici la page est une coquille.
const HEURE = 3_600_000;
const MOCK_SEANCES: SeanceMarker[] = [
  { id: "m1", nom: "City de Bergevin", lat: 16.241, lng: -61.533, debut: Date.now() + 48 * HEURE, statut: "a_venir" },
  { id: "m2", nom: "Stade de Rivière des Pères", lat: 16.005, lng: -61.728, debut: Date.now() + 120 * HEURE, statut: "a_venir" },
  { id: "m3", nom: "Terrain de Sainte-Anne", lat: 16.226, lng: -61.382, debut: Date.now() - 1 * HEURE, statut: "active" },
];

/** Liste des séances (route `/`). Coquille : carte + zone liste placeholder. */
export function SeancesListPage() {
  return (
    <section className="page">
      <h1>Séances près de toi</h1>
      <MapView seances={MOCK_SEANCES} />
      <p className="hint">
        La liste des séances (jauge, éclairage, distance) arrivera en P6.2.
      </p>
    </section>
  );
}
