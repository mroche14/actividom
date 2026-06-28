import { useEffect, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useGeolocation } from "../lib/useGeolocation.js";
import {
  distanceKm,
  formatDateHeure,
  formatJauge,
  initiales,
  labelEclairage,
  labelNatureAcces,
  periodeSeance,
  tauxJauge,
  teintePastille,
  type Inscrit,
  type SeanceDetail,
} from "../lib/seances.js";

/** État du bouton « M'inscrire » (l'inscription n'est jamais refusée côté API). */
type EtatInscription =
  | { statut: "repos" }
  | { statut: "envoi" }
  | { statut: "ok"; deja: boolean }
  | { statut: "erreur"; message: string };

/** Avatar d'un inscrit : photo si disponible, sinon pastille colorée d'initiales. */
function AvatarInscrit({ inscrit }: { inscrit: Inscrit }) {
  if (inscrit.avatarUrl) {
    return <img className="inscrit__avatar" src={inscrit.avatarUrl} alt="" loading="lazy" />;
  }
  return (
    <span
      className="inscrit__avatar inscrit__avatar--initiales"
      style={{ "--teinte": `var(${teintePastille(inscrit.pseudo)})` } as CSSProperties}
      aria-hidden="true"
    >
      {initiales(inscrit.pseudo)}
    </span>
  );
}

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
  const [inscription, setInscription] = useState<EtatInscription>({ statut: "repos" });
  const position = useGeolocation();

  useEffect(() => {
    if (!id) return;
    let annule = false;
    setDetail(null);
    setIntrouvable(false);
    setErreur(null);
    setInscription({ statut: "repos" });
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

  /** Inscription à la séance (`POST …/inscription`), puis rafraîchit la jauge. */
  async function sInscrire() {
    if (!id) return;
    setInscription({ statut: "envoi" });
    try {
      const res = await api.post<{ ok: true; deja?: boolean }>(
        `/api/seances/${id}/inscription`,
        {},
      );
      // On recharge le détail pour refléter l'inscription (jauge + liste).
      const frais = await api.get<SeanceDetail>(`/api/seances/${id}`);
      setDetail(frais);
      setInscription({ statut: "ok", deja: res.deja === true });
    } catch (e: unknown) {
      // Sans session ouverte (login à venir), l'API répond 401 : message clair.
      const message =
        e instanceof Error && e.message.includes("401")
          ? "Connecte-toi pour t'inscrire à cette séance."
          : "Impossible de t'inscrire pour l'instant. Réessaie.";
      setInscription({ statut: "erreur", message });
    }
  }

  const retour = (
    <Link className="lien-retour" to="/">
      ← Retour aux séances
    </Link>
  );

  if (introuvable) {
    return (
      <section className="page">
        {retour}
        <h1>Séance introuvable</h1>
        <div className="vide">
          <span className="vide__emoji" aria-hidden="true">🔎</span>
          <strong>Cette séance n'existe pas (ou plus)</strong>
          <span>Elle a peut-être été supprimée. Retrouve les séances à venir.</span>
          <Link className="bouton" to="/">
            Voir les séances
          </Link>
        </div>
      </section>
    );
  }

  if (erreur) {
    return (
      <section className="page">
        {retour}
        <h1>Détail de la séance</h1>
        <p role="alert" className="erreur">{erreur}</p>
      </section>
    );
  }

  if (detail === null) {
    return (
      <section className="page detail">
        {retour}
        <h1>Détail de la séance</h1>
        <p role="status" className="hint">Chargement de la séance…</p>
        <div className="detail-skel" aria-hidden="true">
          <div className="detail-skel__ligne" />
          <div className="detail-skel__bloc" />
          <div className="detail-skel__bloc" />
        </div>
      </section>
    );
  }

  const { seance, terrain, inscrits, jauge } = detail;
  const km = distanceKm(position, terrain);
  const periode = periodeSeance(seance.debut);
  const taux = tauxJauge(jauge.inscrits, jauge.ideal);
  const restants =
    jauge.ideal != null ? Math.max(0, jauge.ideal - jauge.inscrits) : null;

  return (
    <section className="page detail">
      {retour}

      <header className="detail-hero">
        <span className="detail-hero__periode" data-periode={periode}>
          <span aria-hidden="true">{periode === "jour" ? "☀" : "🌙"}</span>
          {periode === "jour" ? "Séance de jour" : "Séance du soir"}
        </span>
        <h1>{terrain.nom}</h1>
        <p className="detail-hero__when">{formatDateHeure(seance.debut)}</p>
        <ul className="meta">
          {terrain.commune && <li className="seance__commune">{terrain.commune}</li>}
          <li className="seance__tag">{labelEclairage(terrain.eclairage)}</li>
          <li>{labelNatureAcces(terrain.natureAcces)}</li>
          {km !== null && <li className="seance__dist">à ~{km} km</li>}
        </ul>
      </header>

      <div className="block jauge-card">
        <h2>Jauge</h2>
        <div
          className="jauge"
          style={taux !== null ? ({ "--taux": taux } as CSSProperties) : undefined}
        >
          <span className="jauge__pilule">{formatJauge(jauge.inscrits, jauge.ideal)}</span>
          {taux !== null && (
            <span className="jauge__barre">
              <span className="jauge__fill" />
            </span>
          )}
        </div>
        <p className="jauge__note">
          {restants === null
            ? "La jauge oriente l'organisation — elle ne bloque jamais."
            : restants > 0
              ? `Encore ${restants} joueur${restants > 1 ? "s" : ""} pour la jauge idéale.`
              : "Jauge idéale atteinte — chaque inscrit de plus reste bienvenu."}
        </p>
      </div>

      <div className="block">
        <h2>Inscrits ({inscrits.length})</h2>
        {inscrits.length === 0 ? (
          <p className="hint">Personne d'inscrit pour l'instant — sois le premier.</p>
        ) : (
          <ul className="inscrits">
            {inscrits.map((j) => (
              <li key={j.id} className="inscrit">
                <AvatarInscrit inscrit={j} />
                <span className="inscrit__pseudo">{j.pseudo}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="detail-actions">
        <button
          type="button"
          className="bouton"
          onClick={sInscrire}
          disabled={inscription.statut === "envoi" || inscription.statut === "ok"}
        >
          {inscription.statut === "ok" ? "Inscription confirmée" : "M'inscrire"}
        </button>
        <Link className="bouton-secondaire" to={`/seances/${seance.id}/noter`}>
          Noter les joueurs
        </Link>
      </div>

      {inscription.statut === "ok" && (
        <p role="status" className="succes">
          {inscription.deja ? "Tu étais déjà inscrit à cette séance." : "Tu es inscrit, à bientôt sur le terrain !"}
        </p>
      )}
      {inscription.statut === "erreur" && (
        <p role="alert" className="erreur">{inscription.message}</p>
      )}
    </section>
  );
}
