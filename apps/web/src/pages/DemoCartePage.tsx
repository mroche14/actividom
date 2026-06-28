import { MapView } from "../components/MapView.js";
import { PlayerCard } from "../components/PlayerCard.js";
import type { SeanceMarker } from "../lib/map.js";

/**
 * Séances mock (coords Guadeloupe) pour VOIR les marqueurs soignés + le ballon
 * 3D sur la séance active, sans dépendre de l'API. Sainte-Anne est « active »
 * (ballon + pulsation), les deux autres « à venir » (pins propres).
 */
const SEANCES_DEMO: SeanceMarker[] = [
  {
    id: "demo-goy",
    nom: "City-stade de Goyave",
    lat: 16.13,
    lng: -61.57,
    debut: Date.now(),
    statut: "active",
  },
  {
    id: "demo-saa",
    nom: "Terrain de Sainte-Anne",
    lat: 16.2266,
    lng: -61.3856,
    debut: Date.now() + 2 * 3600_000,
    statut: "a_venir",
  },
  {
    id: "demo-bt",
    nom: "Terrain de Basse-Terre",
    lat: 15.9958,
    lng: -61.7292,
    debut: Date.now() + 26 * 3600_000,
    statut: "a_venir",
  },
];

/**
 * Page de démonstration des éléments signature de la carte (route `/demo/carte`,
 * **DEV uniquement** — la route n'est montée que si `import.meta.env.DEV`, cf.
 * App.tsx). Elle existe pour VOIR la carte joueur enrichie (calibrée / en
 * calibration) ET les marqueurs de séances soignés + le ballon 3D sur les
 * séances actives, sans dépendre d'une session ni de l'API. Référence de design
 * vivante, non incluse dans le build de production.
 */
export function DemoCartePage() {
  return (
    <section className="page">
      <h1>Démo — carte joueur</h1>
      <p className="hint">
        Aperçu des éléments signature. Page de développement, non incluse dans le
        build de production.
      </p>

      <h2>Marqueurs de séances + ballon 3D</h2>
      <p className="hint">
        Pins soignés (halo, couleur par statut) ; séance « active » (Goyave) mise
        en avant par un anneau pulsant et un ballon de foot flottant.
      </p>
      <MapView seances={SEANCES_DEMO} />

      <h2>Carte joueur</h2>
      <div className="demo-cartes">
        <PlayerCard
          pseudo="Ti Jo"
          noteGlobale={78}
          position="MIL"
          axes={{ vitesse: 82, technique: 80, passe: 76, defense: 70, physique: 74 }}
          fairPlay={90}
        />
        <PlayerCard
          pseudo="Kévin"
          noteGlobale={64}
          position="ATT"
          axes={{ vitesse: 71, technique: 60, passe: 58, defense: 49, physique: 67 }}
          fairPlay={72}
          enCalibration
        />
      </div>
    </section>
  );
}
