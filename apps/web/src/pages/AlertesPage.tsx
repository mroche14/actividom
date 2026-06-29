import { useEffect, useState, type FormEvent } from "react";
import { COMMUNES_GUADELOUPE, createAlerteSchema } from "@actividom/shared";
import { MapView } from "../components/MapView.js";
import { NotificationsToggle } from "../components/NotificationsToggle.js";
import { api } from "../lib/api.js";
import { messagesZod } from "../lib/zodErreurs.js";

/** Une alerte telle que renvoyée par l'API (`GET`/`POST /api/alertes`). */
interface Alerte {
  id: string;
  libelle: string | null;
  centreLat: number | null;
  centreLng: number | null;
  rayonKm: number | null;
  communes: string | null; // tableau de communes en JSON, ou null
}

type Centre = { lat: number; lng: number };
type ModeRayon = "minutes" | "km";

/** Parse la colonne `communes` (chaîne JSON) en tableau ; vide si null/illisible. */
function parseCommunes(json: string | null): string[] {
  if (!json) return [];
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

/** Décrit la zone d'une alerte (rayon km et/ou communes) pour l'affichage. */
function decrireZone(a: Alerte): string {
  const parts: string[] = [];
  if (a.rayonKm != null) parts.push(`rayon ~${a.rayonKm} km`);
  const communes = parseCommunes(a.communes);
  if (communes.length > 0) parts.push(communes.join(", "));
  return parts.join(" · ") || "—";
}

/**
 * Réglages d'alertes (route `/alertes`). Liste les alertes du joueur
 * (`GET /api/alertes`), permet d'en créer une (rayon en minutes OU en km, autour
 * d'un centre choisi SUR LA CARTE, et/ou une sélection de communes) et d'en
 * supprimer (`DELETE /api/alertes/:id`, owner-only côté Worker).
 *
 * Le payload est validé côté front par le schéma zod PARTAGÉ `createAlerteSchema`
 * AVANT l'envoi (le `.refine` impose au moins une zone : centre+rayon et/ou
 * communes) ; le Worker revalide. Les actions exigent une session : sans login
 * (P1.4) l'API renvoie 401, géré ici par un message clair (bout-en-bout = P6.7).
 */
export function AlertesPage() {
  const [alertes, setAlertes] = useState<Alerte[] | null>(null);
  const [chargementErreur, setChargementErreur] = useState<string | null>(null);

  // État du formulaire de création.
  const [libelle, setLibelle] = useState("");
  const [modeRayon, setModeRayon] = useState<ModeRayon>("minutes");
  const [minutes, setMinutes] = useState("");
  const [km, setKm] = useState("");
  const [centre, setCentre] = useState<Centre | null>(null);
  const [communes, setCommunes] = useState<string[]>([]);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [succes, setSucces] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    api
      .get<Alerte[]>("/api/alertes")
      .then((data) => {
        if (!annule) setAlertes(data);
      })
      .catch(() => {
        if (!annule) setChargementErreur("Impossible de charger tes alertes.");
      });
    return () => {
      annule = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErreurs([]);
    setSucces(null);

    // Construit le payload : on n'inclut un champ que s'il est renseigné, pour
    // laisser le `.refine` trancher (centre+rayon et/ou communes).
    const payload: Record<string, unknown> = {};
    if (libelle.trim()) payload.libelle = libelle.trim();
    if (centre) payload.centre = centre;
    if (modeRayon === "minutes" && minutes.trim()) payload.rayonMinutes = Number(minutes);
    if (modeRayon === "km" && km.trim()) payload.rayonKm = Number(km);
    if (communes.length > 0) payload.communes = communes;

    const parsed = createAlerteSchema.safeParse(payload);
    if (!parsed.success) {
      setErreurs(messagesZod(parsed.error));
      return;
    }

    try {
      const creee = await api.post<Alerte>("/api/alertes", parsed.data);
      setAlertes((cur) => [creee, ...(cur ?? [])]);
      setSucces("Alerte créée.");
      // Réinitialise les champs de zone (on garde le mode de rayon choisi).
      setLibelle("");
      setMinutes("");
      setKm("");
      setCentre(null);
      setCommunes([]);
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreurs(["Connecte-toi pour créer une alerte."]);
      } else {
        setErreurs(["Impossible de créer l'alerte. Réessaie."]);
      }
    }
  }

  async function supprimer(id: string) {
    setErreurs([]);
    setSucces(null);
    try {
      await api.del(`/api/alertes/${id}`);
      setAlertes((cur) => (cur ?? []).filter((a) => a.id !== id));
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreurs(["Connecte-toi pour gérer tes alertes."]);
      } else {
        setErreurs(["Impossible de supprimer l'alerte. Réessaie."]);
      }
    }
  }

  return (
    <section className="page page--alertes">
      <h1>Réglages d'alertes</h1>
      <p className="form-intro">
        Définis tes zones : on te prévient dès qu'une séance ouvre près de toi.
      </p>

      <NotificationsToggle />

      <section className="alertes-section" aria-label="Mes alertes">
        <h2>Mes alertes</h2>
        {chargementErreur && <p role="alert" className="erreur">{chargementErreur}</p>}
        {!chargementErreur && alertes === null && (
          <p className="hint">Chargement de tes alertes…</p>
        )}
        {!chargementErreur && alertes !== null && alertes.length === 0 && (
          <div className="vide">
            <span className="vide__emoji" aria-hidden="true">🔔</span>
            <strong>Aucune alerte pour le moment</strong>
            <span>Crée-en une pour être prévenu des séances près de toi.</span>
          </div>
        )}

        {alertes !== null && alertes.length > 0 && (
          <ul className="alertes-cards">
            {alertes.map((a) => (
              <li key={a.id} className="alerte">
                <div className="alerte__corps">
                  <span className="alerte__libelle">{a.libelle || "Alerte"}</span>
                  <span className="alerte__zone">{decrireZone(a)}</span>
                </div>
                <button
                  type="button"
                  className="alerte__supprimer"
                  onClick={() => supprimer(a.id)}
                >
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form className="formulaire" onSubmit={onSubmit} noValidate>
        <h2>Créer une alerte</h2>

        <div className="form-groupe">
          <p className="form-groupe__titre">Repère</p>
          <div className="champ">
            <label htmlFor="libelle">Libellé (optionnel)</label>
            <input
              id="libelle"
              value={libelle}
              onChange={(e) => setLibelle(e.target.value)}
              placeholder="Ex. Autour de chez moi"
            />
          </div>
        </div>

        <div className="form-groupe">
          <p className="form-groupe__titre">Rayon</p>
          <div className="champ">
            <label htmlFor="modeRayon">Unité du rayon</label>
            <select
              id="modeRayon"
              value={modeRayon}
              onChange={(e) => setModeRayon(e.target.value as ModeRayon)}
            >
              <option value="minutes">Minutes de trajet</option>
              <option value="km">Kilomètres</option>
            </select>
          </div>

          {modeRayon === "minutes" ? (
            <div className="champ">
              <label htmlFor="rayonMinutes">Rayon (minutes)</label>
              <input
                id="rayonMinutes"
                type="number"
                min={1}
                max={180}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </div>
          ) : (
            <div className="champ">
              <label htmlFor="rayonKm">Rayon (km)</label>
              <input
                id="rayonKm"
                type="number"
                step="any"
                min={0.5}
                max={200}
                value={km}
                onChange={(e) => setKm(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="form-groupe">
          <p className="form-groupe__titre">Zone</p>
          <div className="champ">
            <label htmlFor="communes">Communes (sélection multiple)</label>
            <select
              id="communes"
              multiple
              value={communes}
              onChange={(e) =>
                setCommunes(Array.from(e.target.selectedOptions, (o) => o.value))
              }
            >
              {COMMUNES_GUADELOUPE.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="champ">
            <span className="champ__libelle">Centre sur la carte</span>
            <p className="champ__aide">
              Touche la carte pour placer le centre de ta zone.
            </p>
            <MapView onPickCenter={setCentre} />
            {centre ? (
              <p className="centre-choisi" aria-live="polite">
                <span className="centre-choisi__pin" aria-hidden="true">📍</span>
                <span className="centre-choisi__coord">
                  Centre placé —{" "}
                  <strong>
                    {centre.lat.toFixed(4)}, {centre.lng.toFixed(4)}
                  </strong>
                </span>
                <button type="button" className="lien-action" onClick={() => setCentre(null)}>
                  Effacer
                </button>
              </p>
            ) : (
              <p className="hint" aria-live="polite">
                Aucun centre choisi pour l'instant.
              </p>
            )}
          </div>
        </div>

        {erreurs.length > 0 && (
          <ul className="erreurs" role="alert">
            {erreurs.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        )}
        {succes && <p className="succes" role="status">{succes}</p>}

        <button type="submit" className="bouton--bloc">Créer l'alerte</button>
      </form>
    </section>
  );
}
