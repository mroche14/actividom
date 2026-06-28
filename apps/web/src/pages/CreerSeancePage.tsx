import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { createSeanceSchema } from "@swe/shared";
import { api } from "../lib/api.js";
import { messagesZod } from "../lib/zodErreurs.js";
import type { Terrain } from "../lib/seances.js";

/**
 * Convertit la valeur d'un `<input type="datetime-local">` (heure LOCALE, sans
 * fuseau) en ISO 8601 UTC (`…Z`), forme attendue par `createSeanceSchema.debut`.
 * Valeur vide ou date invalide → chaîne vide (rejetée par zod `.datetime()`).
 */
function toIsoUtc(local: string): string {
  if (!local) return "";
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/**
 * Créer une séance (route `/seances/nouvelle`). Le `<select>` de terrain est
 * peuplé par `GET /api/terrains` (public). Le formulaire est validé côté front
 * par le schéma zod PARTAGÉ `createSeanceSchema` AVANT l'envoi ; le Worker
 * revalide. Le POST exige une session : sans login (P1.4) il renvoie 401, géré
 * ici par un message clair.
 */
export function CreerSeancePage() {
  const navigate = useNavigate();
  const [terrains, setTerrains] = useState<Terrain[] | null>(null);
  const [terrainId, setTerrainId] = useState("");
  const [debut, setDebut] = useState("");
  const [joueurIdeal, setJoueurIdeal] = useState("");
  const [description, setDescription] = useState("");
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [succes, setSucces] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    api
      .get<Terrain[]>("/api/terrains")
      .then((data) => {
        if (!annule) setTerrains(data);
      })
      .catch(() => {
        if (!annule) setTerrains([]);
      });
    return () => {
      annule = true;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErreurs([]);
    setSucces(null);

    if (!terrainId) {
      setErreurs(["Choisis un terrain."]);
      return;
    }

    const payload = {
      terrainId,
      debut: toIsoUtc(debut),
      ...(joueurIdeal.trim() ? { joueurIdeal: Number(joueurIdeal) } : {}),
      ...(description.trim() ? { description: description.trim() } : {}),
    };

    const parsed = createSeanceSchema.safeParse(payload);
    if (!parsed.success) {
      setErreurs(messagesZod(parsed.error));
      return;
    }

    try {
      await api.post("/api/seances", parsed.data);
      setSucces("Séance créée.");
      navigate("/");
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreurs(["Connecte-toi pour créer une séance."]);
      } else {
        setErreurs(["Impossible de créer la séance. Réessaie."]);
      }
    }
  }

  return (
    <section className="page">
      <h1>Créer une séance</h1>

      <form className="formulaire" onSubmit={onSubmit} noValidate>
        <div className="champ">
          <label htmlFor="terrainId">Terrain</label>
          <select
            id="terrainId"
            value={terrainId}
            onChange={(e) => setTerrainId(e.target.value)}
          >
            <option value="">
              {terrains === null ? "Chargement…" : "— Choisis un terrain —"}
            </option>
            {(terrains ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.commune ? `${t.nom} — ${t.commune}` : t.nom}
              </option>
            ))}
          </select>
        </div>

        <div className="champ">
          <label htmlFor="debut">Date et heure</label>
          <input
            id="debut"
            type="datetime-local"
            value={debut}
            onChange={(e) => setDebut(e.target.value)}
          />
        </div>

        <div className="champ">
          <label htmlFor="joueurIdeal">Nombre idéal de joueurs (optionnel)</label>
          <input
            id="joueurIdeal"
            type="number"
            min={2}
            max={40}
            value={joueurIdeal}
            onChange={(e) => setJoueurIdeal(e.target.value)}
          />
        </div>

        <div className="champ">
          <label htmlFor="description">Description (optionnel)</label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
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

        <button type="submit">Créer la séance</button>
      </form>
    </section>
  );
}
