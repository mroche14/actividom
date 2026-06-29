import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { MapView } from "../components/MapView.js";
import type { SeanceMarker } from "../lib/map.js";
import { api } from "../lib/api.js";
import { useGeolocation } from "../lib/useGeolocation.js";
import {
  ecrireCacheSeances,
  formatAnciennete,
  lireCacheSeances,
} from "../lib/cacheSeances.js";
import {
  distanceKm,
  formatDateHeure,
  formatJauge,
  labelEclairage,
  periodeSeance,
  tauxJauge,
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
  // Rendu optimiste : si une liste est déjà en cache (lue lors d'une précédente
  // visite), on l'affiche immédiatement puis on rafraîchit depuis l'API.
  const [items, setItems] = useState<SeanceListItem[] | null>(
    () => lireCacheSeances()?.seances ?? null,
  );
  const [erreur, setErreur] = useState<string | null>(null);
  // Non-null quand on affiche la dernière liste connue faute de réseau : porte
  // l'horodatage du cache pour informer de sa fraîcheur (indicateur hors-ligne).
  const [repli, setRepli] = useState<{ horodatage: number } | null>(null);
  const position = useGeolocation();

  useEffect(() => {
    let annule = false;
    api
      .get<SeanceListItem[]>("/api/seances")
      .then((data) => {
        if (annule) return;
        // En ligne : on mémorise la liste fraîche et on quitte tout mode repli.
        ecrireCacheSeances(data);
        setItems(data);
        setErreur(null);
        setRepli(null);
      })
      .catch(() => {
        if (annule) return;
        // Échec réseau (hors-ligne / mauvaise couverture) : on retombe sur la
        // dernière liste connue si on en a une, sinon on signale l'erreur.
        const cache = lireCacheSeances();
        if (cache) {
          setItems(cache.seances);
          setRepli({ horodatage: cache.horodatage });
        } else {
          setErreur("Impossible de charger les séances.");
        }
      });
    return () => {
      annule = true;
    };
  }, []);

  return (
    <section className="page page--accueil">
      <h1>Séances près de toi</h1>
      {/* Ancre de l'onglet « Carte » (barre d'onglets) : focus sur la carte. */}
      <div id="carte">
        <MapView seances={items ? versMarqueurs(items) : []} />
      </div>

      {erreur && <p role="alert" className="erreur">{erreur}</p>}
      {repli && (
        <p role="status" className="hors-ligne">
          Mode hors-ligne — voici la dernière liste connue (
          {formatAnciennete(repli.horodatage)}). Elle se rafraîchira dès le retour
          du réseau.
        </p>
      )}
      {!erreur && items === null && <p className="hint">Chargement des séances…</p>}
      {!erreur && items !== null && items.length === 0 && (
        <div className="accueil-vide">
          <img
            className="accueil-vide__illu"
            src="/illu-seances-vide.webp"
            alt=""
            width="900"
            height="900"
            loading="lazy"
            decoding="async"
          />
          <div className="accueil-vide__texte">
            <strong>Aucune séance à venir près de toi</strong>
            <p className="accueil-vide__invite">
              Organise la première : choisis un terrain, fixe l'heure et lance
              l'invitation. ⚽
            </p>
            <div className="accueil-vide__actions">
              <Link className="bouton" to="/seances/nouvelle">
                Organiser une séance
              </Link>
              <Link className="bouton-secondaire" to="/terrains/nouveau">
                Ajouter un terrain
              </Link>
            </div>
          </div>
        </div>
      )}

      {items !== null && items.length > 0 && (
        <ul className="seances">
          {items.map((it) => {
            const km = distanceKm(position, it.terrain);
            const periode = periodeSeance(it.seance.debut);
            const taux = tauxJauge(it.inscrits, it.seance.joueurIdeal);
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
                  <span
                    className="seance__tag"
                    title={periode === "jour" ? "Séance de jour" : "Séance du soir"}
                  >
                    <span className="seance__periode" data-periode={periode} aria-hidden="true">
                      {periode === "jour" ? "☀" : "🌙"}
                    </span>
                    <span>{labelEclairage(it.terrain.eclairage)}</span>
                  </span>
                  <span
                    className="seance__jauge"
                    style={taux !== null ? ({ "--taux": taux } as CSSProperties) : undefined}
                  >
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
