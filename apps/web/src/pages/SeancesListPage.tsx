import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapView } from "../components/MapView.js";
import type { SeanceMarker } from "../lib/map.js";
import { api } from "../lib/api.js";
import { useGeolocation } from "../lib/useGeolocation.js";
import {
  distanceKm,
  formatDateHeure,
  formatJauge,
  labelEclairage,
  type SeanceListItem,
} from "../lib/seances.js";

/** Mappe les séances de l'API vers les marqueurs de la carte. */
function versMarqueurs(items: SeanceListItem[]): SeanceMarker[] {
  return items.map((it) => ({
    id: it.seance.id,
    nom: it.terrain.nom,
    lat: it.terrain.lat,
    lng: it.terrain.lng,
    debut: it.seance.debut,
    // L'API ne renvoie que des séances à venir ; on garde le mappage générique.
    statut: it.seance.debut <= Date.now() ? "active" : "a_venir",
  }));
}

/**
 * Liste des séances à venir (route `/`) : carte + liste alimentées par
 * `GET /api/seances`. Chaque item affiche terrain, éclairage, date/heure, jauge
 * (inscrits / idéal) et, si la géoloc est disponible, la distance au terrain.
 */
export function SeancesListPage() {
  const [items, setItems] = useState<SeanceListItem[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const position = useGeolocation();

  useEffect(() => {
    let annule = false;
    api
      .get<SeanceListItem[]>("/api/seances")
      .then((data) => {
        if (!annule) setItems(data);
      })
      .catch(() => {
        if (!annule) setErreur("Impossible de charger les séances.");
      });
    return () => {
      annule = true;
    };
  }, []);

  return (
    <section className="page">
      <h1>Séances près de toi</h1>
      <MapView seances={items ? versMarqueurs(items) : []} />

      {erreur && <p role="alert" className="erreur">{erreur}</p>}
      {!erreur && items === null && <p className="hint">Chargement des séances…</p>}
      {!erreur && items !== null && items.length === 0 && (
        <p className="hint">Aucune séance à venir pour le moment.</p>
      )}

      {items !== null && items.length > 0 && (
        <ul className="seances">
          {items.map((it) => {
            const km = distanceKm(position, it.terrain);
            return (
              <li key={it.seance.id}>
                <Link
                  to={`/seances/${it.seance.id}`}
                  className="seance"
                  aria-label={it.terrain.nom}
                >
                  <span className="seance__nom">{it.terrain.nom}</span>
                  {it.terrain.commune && (
                    <span className="seance__commune">{it.terrain.commune}</span>
                  )}
                  <span className="seance__tag">{labelEclairage(it.terrain.eclairage)}</span>
                  <span className="seance__jauge">
                    {formatJauge(it.inscrits, it.seance.joueurIdeal)}
                  </span>
                  {km !== null && <span className="seance__dist">à ~{km} km</span>}
                  <span className="seance__when">{formatDateHeure(it.seance.debut)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
