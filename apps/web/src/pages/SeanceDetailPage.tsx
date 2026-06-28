import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useGeolocation } from "../lib/useGeolocation.js";
import {
  distanceKm,
  formatDateHeure,
  formatJauge,
  labelEclairage,
  labelNatureAcces,
  type SeanceDetail,
} from "../lib/seances.js";

/**
 * Détail d'une séance (route `/seances/:id`), alimenté par
 * `GET /api/seances/:id` : terrain (nom, commune, éclairage, nature d'accès),
 * jauge (`jauge.inscrits / jauge.ideal`), liste des inscrits et, si la géoloc
 * est disponible, la distance au terrain. Gère le 404 et l'erreur réseau.
 */
export function SeanceDetailPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState<SeanceDetail | null>(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const position = useGeolocation();

  useEffect(() => {
    if (!id) return;
    let annule = false;
    setDetail(null);
    setIntrouvable(false);
    setErreur(null);
    api
      .get<SeanceDetail>(`/api/seances/${id}`)
      .then((data) => {
        if (!annule) setDetail(data);
      })
      .catch((e: unknown) => {
        if (annule) return;
        // `api.get` lève `Error("API 404")` quand la séance n'existe pas.
        if (e instanceof Error && e.message.includes("404")) setIntrouvable(true);
        else setErreur("Impossible de charger la séance.");
      });
    return () => {
      annule = true;
    };
  }, [id]);

  const retour = (
    <p>
      <Link to="/">← Retour aux séances</Link>
    </p>
  );

  if (introuvable) {
    return (
      <section className="page">
        <h1>Séance introuvable</h1>
        <p className="hint">Cette séance n'existe pas ou a été supprimée.</p>
        {retour}
      </section>
    );
  }

  if (erreur) {
    return (
      <section className="page">
        <h1>Détail de la séance</h1>
        <p role="alert" className="erreur">{erreur}</p>
        {retour}
      </section>
    );
  }

  if (detail === null) {
    return (
      <section className="page">
        <h1>Détail de la séance</h1>
        <p className="hint">Chargement…</p>
      </section>
    );
  }

  const { seance, terrain, inscrits, jauge } = detail;
  const km = distanceKm(position, terrain);

  return (
    <section className="page">
      <h1>Détail de la séance</h1>

      <div className="block">
        <h2>{terrain.nom}</h2>
        <p className="seance__when">{formatDateHeure(seance.debut)}</p>
        <ul className="meta">
          {terrain.commune && <li className="seance__commune">{terrain.commune}</li>}
          <li className="seance__tag">{labelEclairage(terrain.eclairage)}</li>
          <li>{labelNatureAcces(terrain.natureAcces)}</li>
          {km !== null && <li className="seance__dist">à ~{km} km</li>}
        </ul>
      </div>

      <div className="block">
        <h2>Jauge</h2>
        <p className="seance__jauge">{formatJauge(jauge.inscrits, jauge.ideal)}</p>
      </div>

      <div className="block">
        <h2>Inscrits ({inscrits.length})</h2>
        {inscrits.length === 0 ? (
          <p className="hint">Personne d'inscrit pour l'instant.</p>
        ) : (
          <ul className="inscrits">
            {inscrits.map((j) => (
              <li key={j.id}>{j.pseudo}</li>
            ))}
          </ul>
        )}
      </div>

      <p className="block">
        <Link className="bouton" to={`/seances/${seance.id}/noter`}>
          Noter les joueurs
        </Link>
      </p>

      {retour}
    </section>
  );
}
