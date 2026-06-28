import { useEffect, useState } from "react";
import { PlayerCard } from "./components/PlayerCard.js";
import { MapView } from "./components/MapView.js";
import type { SeanceMarker } from "./lib/map.js";
import { api } from "./lib/api.js";

interface SeanceRow {
  seance: { id: string; debut: number; joueurIdeal: number | null; description: string | null };
  terrain: { nom: string; commune: string | null; eclairage: string };
}

// Séances MOCK pour vérifier P5.3 (marqueurs géolocalisés) : 3 coords distinctes
// en Guadeloupe, dont une « active ». Le câblage sur le vrai `GET /api/seances`
// (qui porte `terrain.lat/lng` et `seance.debut`) est prévu en P6.2.
const HEURE = 3_600_000;
const MOCK_SEANCES: SeanceMarker[] = [
  { id: "m1", nom: "City de Bergevin", lat: 16.241, lng: -61.533, debut: Date.now() + 48 * HEURE, statut: "a_venir" },
  { id: "m2", nom: "Stade de Rivière des Pères", lat: 16.005, lng: -61.728, debut: Date.now() + 120 * HEURE, statut: "a_venir" },
  { id: "m3", nom: "Terrain de Sainte-Anne", lat: 16.226, lng: -61.382, debut: Date.now() - 1 * HEURE, statut: "active" },
];

export default function App() {
  const [seances, setSeances] = useState<SeanceRow[]>([]);
  const [apiOk, setApiOk] = useState<boolean | null>(null);

  useEffect(() => {
    api
      .get<SeanceRow[]>("/api/seances")
      .then((rows) => {
        setSeances(rows);
        setApiOk(true);
      })
      .catch(() => setApiOk(false));
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <span className="logo">⚽ SWE</span>
        <span className="tagline">Le foot près de chez toi, en Guadeloupe</span>
      </header>

      <main>
        <section className="hero">
          <PlayerCard
            pseudo="Ti Jo"
            position="MIL"
            noteGlobale={78}
            axes={{ vitesse: 82, technique: 80, passe: 76, defense: 70, physique: 74 }}
            fairPlay={90}
          />
          <div className="hero__pitch">
            <h1>Trouve ton prochain SWE</h1>
            <p>
              Découvre les séances autour de toi, inscris-toi en un toucher, et fais-toi une
              carte de joueur. Aucune frime : juste le niveau que tes potes te reconnaissent.
            </p>
          </div>
        </section>

        <section className="block">
          <h2>Séances près de toi</h2>
          <MapView seances={MOCK_SEANCES} />
        </section>

        <section className="block">
          <h2>À venir</h2>
          {apiOk === false && (
            <p className="hint">
              API non démarrée — lance <code>pnpm dev</code> à la racine (front + back).
            </p>
          )}
          {apiOk && seances.length === 0 && <p className="hint">Aucune séance à venir. Crée la première !</p>}
          <ul className="seances">
            {seances.map((r) => (
              <li key={r.seance.id} className="seance">
                <strong>{r.terrain.nom}</strong>
                {r.terrain.commune && <span className="seance__commune"> · {r.terrain.commune}</span>}
                <span className="seance__when">{new Date(r.seance.debut).toLocaleString("fr-FR")}</span>
                {r.terrain.eclairage === "sans" && <span className="seance__tag">sans éclairage</span>}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
