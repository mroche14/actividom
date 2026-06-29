import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { AxeKey } from "@actividom/shared";
import { PlayerCard } from "../components/PlayerCard.js";
import { api } from "../lib/api.js";
import { deconnexion } from "../lib/auth.js";

/**
 * Réponse de `GET /api/auth/get-session` (Better Auth, monté sous `/api/auth/*`) :
 * `{ user, session }` quand une session est ouverte, sinon `null`. Seul `user`
 * nous intéresse ici (résolution de « moi »).
 */
interface SessionReponse {
  user: { id: string; name?: string | null };
}

/**
 * Carte publique renvoyée par `GET /api/joueurs/:id/carte` (P3.4). Pour une carte
 * PROVISOIRE (joueur jamais noté), les axes / `noteGlobale` / `fairPlay` sont
 * `null` et `nbNotes` vaut 0 (statut « en_calibration »).
 */
interface CarteApi {
  joueurId: string;
  vitesse: number | null;
  technique: number | null;
  passe: number | null;
  defense: number | null;
  physique: number | null;
  fairPlay: number | null;
  noteGlobale: number | null;
  nbNotes: number;
  statut: "en_calibration" | "calibree";
  reevaluationDemandee: boolean;
}

/**
 * Profil / carte du joueur (route `/profil`). La carte FIFA (`PlayerCard`) reflète
 * la vraie carte de l'API, et un bouton « Me faire réévaluer » rouvre la calibration.
 *
 * Résolution de « moi » : on lit la session via `GET /api/auth/get-session`. Sans
 * session (OAuth non configuré → Q1, ou non connecté), pas d'identité : on invite
 * à se connecter (la page de login = P1.4). Avec session, `joueurId = user.id` et
 * `pseudo = user.name` (l'endpoint carte ne porte pas le pseudo).
 *
 * Mapping carte → `PlayerCard` : les `null` de la carte provisoire deviennent 0
 * (note/axes), `fairPlay` absent ⇒ non rendu, et `statut === "en_calibration"`
 * affiche le badge « EN CALIBRATION ». Le bouton de réévaluation n'apparaît que
 * pour une carte calibrée ; au succès, on re-fetch (elle repasse en calibration).
 * Le `POST /api/joueurs/me/reevaluation` exige une session : un 401 renvoie un
 * message « connecte-toi » (e2e authentifié réel = P6.7).
 */
export function ProfilPage() {
  const [sessionChargee, setSessionChargee] = useState(false);
  const [moi, setMoi] = useState<SessionReponse["user"] | null>(null);
  const [carte, setCarte] = useState<CarteApi | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reevaluationEnCours, setReevaluationEnCours] = useState(false);
  const navigate = useNavigate();

  // 1) Résolution de « moi » : lecture seule de la session Better Auth.
  useEffect(() => {
    let annule = false;
    api
      .get<SessionReponse | null>("/api/auth/get-session")
      .then((s) => {
        if (annule) return;
        setMoi(s?.user ?? null);
        setSessionChargee(true);
      })
      .catch(() => {
        if (annule) return;
        setMoi(null);
        setSessionChargee(true);
      });
    return () => {
      annule = true;
    };
  }, []);

  // Charge (ou recharge) la carte du joueur courant depuis l'API.
  const chargerCarte = useCallback(async (joueurId: string) => {
    setErreur(null);
    try {
      setCarte(await api.get<CarteApi>(`/api/joueurs/${joueurId}/carte`));
    } catch {
      setErreur("Impossible de charger ta carte.");
    }
  }, []);

  // 2) Carte depuis l'API, une fois « moi » connu.
  useEffect(() => {
    if (!moi) return;
    setCarte(null);
    void chargerCarte(moi.id);
  }, [moi, chargerCarte]);

  // 3) Bouton « Me faire réévaluer » : rouvre la calibration puis re-fetch.
  async function demanderReevaluation() {
    if (!moi) return;
    setReevaluationEnCours(true);
    setMessage(null);
    setErreur(null);
    try {
      await api.post("/api/joueurs/me/reevaluation", {});
      await chargerCarte(moi.id); // la carte vient de repasser en calibration
      setMessage("Réévaluation demandée — ta carte repasse en calibration.");
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreur("Connecte-toi pour demander une réévaluation.");
      } else {
        setErreur("Impossible de demander la réévaluation. Réessaie.");
      }
    } finally {
      setReevaluationEnCours(false);
    }
  }

  // Déconnexion : ferme la session serveur, efface le token, retour à /connexion.
  async function seDeconnecter() {
    await deconnexion();
    setMoi(null);
    setCarte(null);
    navigate("/connexion");
  }

  if (!sessionChargee) {
    return (
      <section className="page">
        <h1>Mon profil</h1>
        <p className="hint">Chargement…</p>
      </section>
    );
  }

  if (!moi) {
    return (
      <section className="page profil">
        <h1>Mon profil</h1>
        <div className="vide profil__vide">
          <img
            className="vide__illu"
            src="/illu-seances-vide.webp"
            alt=""
            width="900"
            height="900"
            loading="lazy"
            decoding="async"
          />
          <strong>Connecte-toi pour voir ta carte</strong>
          <span>Ta carte joueur façon FIFA et tes 5 axes t'attendent.</span>
          <Link className="bouton" to="/connexion">
            Se connecter
          </Link>
        </div>
      </section>
    );
  }

  if (!carte) {
    return (
      <section className="page">
        <h1>Mon profil</h1>
        {erreur ? (
          <p className="erreur" role="alert">{erreur}</p>
        ) : (
          <p className="hint">Chargement…</p>
        )}
      </section>
    );
  }

  const axes: Record<AxeKey, number> = {
    vitesse: carte.vitesse ?? 0,
    technique: carte.technique ?? 0,
    passe: carte.passe ?? 0,
    defense: carte.defense ?? 0,
    physique: carte.physique ?? 0,
  };

  const calibree = carte.statut === "calibree";

  return (
    <section className="page profil">
      <h1>Mon profil</h1>

      <div className="profil__scene">
        <PlayerCard
          pseudo={moi.name ?? "Joueur"}
          noteGlobale={carte.noteGlobale ?? 0}
          axes={axes}
          fairPlay={carte.fairPlay ?? undefined}
          enCalibration={carte.statut === "en_calibration"}
        />
      </div>

      <div className="profil__statut">
        <span
          className={
            "profil__badge " +
            (calibree ? "profil__badge--calibree" : "profil__badge--provisoire")
          }
        >
          <span className="profil__badge-pastille" aria-hidden="true">
            {calibree ? "☀" : "◷"}
          </span>
          {calibree ? "Carte calibrée" : "Carte provisoire"}
        </span>
        {!calibree && carte.nbNotes === 0 && (
          <p className="profil__statut-note">
            Pas encore de note de tes pairs — joue une séance et fais-toi noter.
          </p>
        )}
      </div>

      {message && (
        <p className="succes" role="status">{message}</p>
      )}
      {erreur && (
        <p className="erreur" role="alert">{erreur}</p>
      )}

      {calibree && (
        <div className="profil__reeval">
          <button
            type="button"
            className="bouton-secondaire"
            onClick={demanderReevaluation}
            disabled={reevaluationEnCours}
          >
            Me faire réévaluer
          </button>
          <p className="profil__reeval-note">
            Remet ta carte à calibrer ; tes prochaines séances te re-notent.
          </p>
        </div>
      )}

      <div className="profil__deconnexion">
        <button type="button" className="lien-action" onClick={seDeconnecter}>
          Se déconnecter
        </button>
      </div>
    </section>
  );
}
