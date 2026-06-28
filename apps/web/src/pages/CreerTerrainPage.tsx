import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  COMMUNES_GUADELOUPE,
  ECLAIRAGE,
  NATURE_ACCES,
  createTerrainSchema,
  type Eclairage,
  type NatureAcces,
} from "@swe/shared";
import { api } from "../lib/api.js";
import { labelEclairage, labelNatureAcces } from "../lib/seances.js";
import { messagesZod } from "../lib/zodErreurs.js";

/** Champ numérique vide → `NaN` (rejeté par zod), sinon sa valeur numérique. */
function toNum(valeur: string): number {
  return valeur.trim() === "" ? NaN : Number(valeur);
}

/**
 * Créer un terrain (route `/terrains/nouveau`). Le formulaire est validé côté
 * front par le schéma zod PARTAGÉ `createTerrainSchema` AVANT l'envoi ; le Worker
 * revalide à la réception (défense en profondeur). Le POST exige une session :
 * sans login (P1.4) il renvoie 401, géré ici par un message clair.
 */
export function CreerTerrainPage() {
  const navigate = useNavigate();
  const [nom, setNom] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [commune, setCommune] = useState("");
  const [natureAcces, setNatureAcces] = useState<NatureAcces>("libre");
  const [eclairage, setEclairage] = useState<Eclairage>("sans");
  const [notes, setNotes] = useState("");
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [succes, setSucces] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErreurs([]);
    setSucces(null);

    const payload = {
      nom,
      coord: { lat: toNum(lat), lng: toNum(lng) },
      natureAcces,
      eclairage,
      ...(commune ? { commune } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    const parsed = createTerrainSchema.safeParse(payload);
    if (!parsed.success) {
      setErreurs(messagesZod(parsed.error));
      return;
    }

    try {
      await api.post("/api/terrains", parsed.data);
      setSucces("Terrain créé.");
      navigate("/");
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreurs(["Connecte-toi pour créer un terrain."]);
      } else {
        setErreurs(["Impossible de créer le terrain. Réessaie."]);
      }
    }
  }

  return (
    <section className="page">
      <h1>Créer un terrain</h1>

      <form className="formulaire" onSubmit={onSubmit} noValidate>
        <div className="champ">
          <label htmlFor="nom">Nom du terrain</label>
          <input id="nom" value={nom} onChange={(e) => setNom(e.target.value)} />
        </div>

        <div className="champ">
          <label htmlFor="lat">Latitude</label>
          <input
            id="lat"
            type="number"
            step="any"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
          />
        </div>

        <div className="champ">
          <label htmlFor="lng">Longitude</label>
          <input
            id="lng"
            type="number"
            step="any"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
          />
        </div>

        <div className="champ">
          <label htmlFor="commune">Commune</label>
          <select
            id="commune"
            value={commune}
            onChange={(e) => setCommune(e.target.value)}
          >
            <option value="">— Aucune —</option>
            {COMMUNES_GUADELOUPE.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="champ">
          <label htmlFor="natureAcces">Nature d'accès</label>
          <select
            id="natureAcces"
            value={natureAcces}
            onChange={(e) => setNatureAcces(e.target.value as NatureAcces)}
          >
            {NATURE_ACCES.map((n) => (
              <option key={n} value={n}>
                {labelNatureAcces(n)}
              </option>
            ))}
          </select>
        </div>

        <div className="champ">
          <label htmlFor="eclairage">Éclairage</label>
          <select
            id="eclairage"
            value={eclairage}
            onChange={(e) => setEclairage(e.target.value as Eclairage)}
          >
            {ECLAIRAGE.map((ec) => (
              <option key={ec} value={ec}>
                {labelEclairage(ec)}
              </option>
            ))}
          </select>
        </div>

        <div className="champ">
          <label htmlFor="notes">Notes (optionnel)</label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {erreurs.length > 0 && (
          <ul className="erreurs" role="alert">
            {erreurs.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        )}
        {succes && <p className="succes">{succes}</p>}

        <button type="submit">Créer le terrain</button>
      </form>
    </section>
  );
}
