import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { createSeanceSchema } from "@actividom/shared";
import { api } from "../lib/api.js";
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

/** Messages d'erreur FR, par champ (le texte brut de zod est en anglais). */
const MSG_CHAMP_SEANCE: Record<string, string> = {
  terrainId: "Choisis un terrain.",
  debut: "Choisis une date et une heure valides.",
  joueurIdeal: "Entre 2 et 40 joueurs (nombre entier).",
  description: "Description trop longue (1000 caractères maximum).",
};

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
  // Erreurs par champ (teinte hibiscus + message sous le champ) et erreurs de
  // niveau formulaire (401, réseau…) regroupées dans le bandeau `role="alert"`.
  const [champErreurs, setChampErreurs] = useState<Record<string, string>>({});
  const [erreursGenerales, setErreursGenerales] = useState<string[]>([]);
  const [succes, setSucces] = useState<string | null>(null);

  const aDesErreurs =
    erreursGenerales.length > 0 || Object.keys(champErreurs).length > 0;

  /** `aria-describedby` d'un champ : son aide + son éventuelle erreur. */
  function decritPar(id: string): string {
    return champErreurs[id] ? `${id}-hint ${id}-erreur` : `${id}-hint`;
  }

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
    setChampErreurs({});
    setErreursGenerales([]);
    setSucces(null);

    if (!terrainId) {
      setChampErreurs({ terrainId: MSG_CHAMP_SEANCE.terrainId! });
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
      const champs: Record<string, string> = {};
      const generales: string[] = [];
      for (const issue of parsed.error.issues) {
        const id = typeof issue.path[0] === "string" ? issue.path[0] : null;
        if (id && id in MSG_CHAMP_SEANCE) champs[id] ??= MSG_CHAMP_SEANCE[id]!;
        else generales.push("Vérifie les informations saisies.");
      }
      setChampErreurs(champs);
      setErreursGenerales(generales);
      return;
    }

    try {
      await api.post("/api/seances", parsed.data);
      setSucces("Séance créée.");
      navigate("/");
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreursGenerales(["Connecte-toi pour créer une séance."]);
      } else {
        setErreursGenerales(["Impossible de créer la séance. Réessaie."]);
      }
    }
  }

  return (
    <section className="page page--formulaire">
      <h1>Créer une séance</h1>
      <p className="form-intro">
        Propose un créneau sur un terrain : les joueurs autour le verront sur la
        carte et pourront s'inscrire.
      </p>

      <form className="formulaire" onSubmit={onSubmit} noValidate>
        {aDesErreurs && (
          <div className="form-alerte" role="alert">
            <span className="form-alerte__icone" aria-hidden="true">
              ⚠️
            </span>
            <div>
              {erreursGenerales.length > 0 ? (
                erreursGenerales.length === 1 ? (
                  <p>{erreursGenerales[0]}</p>
                ) : (
                  <ul>
                    {erreursGenerales.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                )
              ) : (
                <p>Quelques champs sont à corriger — vois le détail ci-dessous.</p>
              )}
            </div>
          </div>
        )}

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Terrain</legend>
          <div
            className={`champ${champErreurs.terrainId ? " champ--erreur" : ""}`}
          >
            <label htmlFor="terrainId">Terrain</label>
            <select
              id="terrainId"
              value={terrainId}
              onChange={(e) => setTerrainId(e.target.value)}
              aria-invalid={champErreurs.terrainId ? true : undefined}
              aria-describedby={decritPar("terrainId")}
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
            <p className="hint" id="terrainId-hint">
              Le lieu de la séance. Crée d'abord le terrain s'il manque.
            </p>
            {champErreurs.terrainId && (
              <p className="champ__erreur" id="terrainId-erreur">
                {champErreurs.terrainId}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Quand</legend>
          <div className={`champ${champErreurs.debut ? " champ--erreur" : ""}`}>
            <label htmlFor="debut">Date et heure</label>
            <input
              id="debut"
              type="datetime-local"
              value={debut}
              onChange={(e) => setDebut(e.target.value)}
              aria-invalid={champErreurs.debut ? true : undefined}
              aria-describedby={decritPar("debut")}
            />
            <p className="hint" id="debut-hint">
              Heure locale Guadeloupe.
            </p>
            {champErreurs.debut && (
              <p className="champ__erreur" id="debut-erreur">
                {champErreurs.debut}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Détails</legend>
          <div
            className={`champ${champErreurs.joueurIdeal ? " champ--erreur" : ""}`}
          >
            <label htmlFor="joueurIdeal">Nombre idéal de joueurs (optionnel)</label>
            <input
              id="joueurIdeal"
              type="number"
              min={2}
              max={40}
              inputMode="numeric"
              value={joueurIdeal}
              onChange={(e) => setJoueurIdeal(e.target.value)}
              aria-invalid={champErreurs.joueurIdeal ? true : undefined}
              aria-describedby={decritPar("joueurIdeal")}
            />
            <p className="hint" id="joueurIdeal-hint">
              Jauge indicative, ne bloque jamais l'inscription (2 à 40).
            </p>
            {champErreurs.joueurIdeal && (
              <p className="champ__erreur" id="joueurIdeal-erreur">
                {champErreurs.joueurIdeal}
              </p>
            )}
          </div>

          <div
            className={`champ${champErreurs.description ? " champ--erreur" : ""}`}
          >
            <label htmlFor="description">Description (optionnel)</label>
            <textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-invalid={champErreurs.description ? true : undefined}
              aria-describedby={decritPar("description")}
            />
            <p className="hint" id="description-hint">
              Niveau attendu, format (5v5…), ce qu'il faut apporter.
            </p>
            {champErreurs.description && (
              <p className="champ__erreur" id="description-erreur">
                {champErreurs.description}
              </p>
            )}
          </div>
        </fieldset>

        {succes && <p className="succes">{succes}</p>}

        <button type="submit" className="bouton--bloc">
          Créer la séance
        </button>
      </form>
    </section>
  );
}
