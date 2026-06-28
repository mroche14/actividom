import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AXES,
  AXE_KEYS,
  RATING_MIN,
  RATING_MAX,
  createNoteSchema,
  type AxeKey,
} from "@swe/shared";
import { api } from "../lib/api.js";
import { messagesZod } from "../lib/zodErreurs.js";
import type { Inscrit } from "../lib/seances.js";

/** Note 1..5 par défaut (milieu d'échelle) attribuée à chaque axe avant réglage. */
const NOTE_DEFAUT = 3;

type Notes = { axes: Record<AxeKey, number>; fairPlay: number };

function notesParDefaut(): Notes {
  return {
    axes: Object.fromEntries(AXE_KEYS.map((k) => [k, NOTE_DEFAUT])) as Record<AxeKey, number>,
    fairPlay: NOTE_DEFAUT,
  };
}

/**
 * Écran de fin de séance (route `/seances/:id/noter`) : noter les présents
 * encore « en calibration ». `GET /api/notes/a-noter/:id` liste les cibles que
 * le joueur courant peut/doit noter (exclut soi/calibrés/déjà-notés). Pour
 * chacune : les 5 axes de jeu (Vitesse, Technique, Passe, Défense, Physique) et
 * le Fair-play — SÉPARÉ, il n'entre pas dans la note globale (CONTEXT.md).
 *
 * À la validation d'une cible : on construit le payload `createNoteSchema`, on
 * le valide côté front AVANT l'envoi (le Worker revalide), puis `POST /api/notes`.
 * Le Worker recalcule alors la carte de la cible (chaîne « noter → carte mise à
 * jour », prouvée en P3.2). Le POST exige une session : sans login (P1.4) il
 * renvoie 401, géré ici par un message clair (e2e authentifié réel = P6.7).
 */
export function NotationPage() {
  const { id: seanceId } = useParams();
  const [cibles, setCibles] = useState<Inscrit[] | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, Notes>>({});
  const [erreurs, setErreurs] = useState<Record<string, string[]>>({});
  const [succes, setSucces] = useState<string | null>(null);

  useEffect(() => {
    if (!seanceId) return;
    let annule = false;
    setCibles(null);
    setErreurChargement(null);
    api
      .get<Inscrit[]>(`/api/notes/a-noter/${seanceId}`)
      .then((data) => {
        if (annule) return;
        setCibles(data);
        setNotes(Object.fromEntries(data.map((c) => [c.id, notesParDefaut()])));
      })
      .catch(() => {
        if (!annule) setErreurChargement("Impossible de charger les joueurs à noter.");
      });
    return () => {
      annule = true;
    };
  }, [seanceId]);

  function reglerAxe(cibleId: string, axe: AxeKey, valeur: number) {
    setNotes((prev) => {
      const n = prev[cibleId] ?? notesParDefaut();
      return { ...prev, [cibleId]: { ...n, axes: { ...n.axes, [axe]: valeur } } };
    });
  }

  function reglerFairPlay(cibleId: string, valeur: number) {
    setNotes((prev) => {
      const n = prev[cibleId] ?? notesParDefaut();
      return { ...prev, [cibleId]: { ...n, fairPlay: valeur } };
    });
  }

  async function soumettre(e: FormEvent, cible: Inscrit) {
    e.preventDefault();
    setSucces(null);
    setErreurs((prev) => ({ ...prev, [cible.id]: [] }));

    const n = notes[cible.id] ?? notesParDefaut();
    const payload = {
      seanceId,
      cibleJoueurId: cible.id,
      axes: n.axes,
      fairPlay: n.fairPlay,
    };

    // Garde-fou : le schéma PARTAGÉ valide la forme avant tout réseau.
    const parsed = createNoteSchema.safeParse(payload);
    if (!parsed.success) {
      setErreurs((prev) => ({ ...prev, [cible.id]: messagesZod(parsed.error) }));
      return;
    }

    try {
      await api.post("/api/notes", parsed.data);
      // Note enregistrée : sa carte vient d'être recalculée côté Worker. On
      // retire la cible de la liste « à noter » et on confirme la mise à jour.
      setCibles((prev) => (prev ?? []).filter((c) => c.id !== cible.id));
      setSucces(`Note enregistrée — carte de ${cible.pseudo} mise à jour.`);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes("401")
          ? "Connecte-toi pour noter."
          : err instanceof Error && err.message.includes("403")
            ? "Tu dois être inscrit à la séance pour noter."
            : "Impossible d'enregistrer la note. Réessaie.";
      setErreurs((prev) => ({ ...prev, [cible.id]: [msg] }));
    }
  }

  const retour = (
    <p>
      <Link to={`/seances/${seanceId}`}>← Retour à la séance</Link>
    </p>
  );

  if (erreurChargement) {
    return (
      <section className="page">
        <h1>Noter les joueurs</h1>
        <p role="alert" className="erreur">{erreurChargement}</p>
        {retour}
      </section>
    );
  }

  if (cibles === null) {
    return (
      <section className="page">
        <h1>Noter les joueurs</h1>
        <p className="hint">Chargement…</p>
      </section>
    );
  }

  return (
    <section className="page">
      <h1>Noter les joueurs</h1>
      <p className="hint">
        Note les présents encore en calibration : les 5 axes de jeu, plus le
        fair-play (séparé, il n'entre pas dans la note globale).
      </p>

      {succes && (
        <p className="succes" role="status">{succes}</p>
      )}

      {cibles.length === 0 ? (
        <p className="hint">Personne à noter — tous les présents sont calibrés.</p>
      ) : (
        <ul className="notation">
          {cibles.map((cible) => {
            const n = notes[cible.id] ?? notesParDefaut();
            const erreursCible = erreurs[cible.id] ?? [];
            return (
              <li key={cible.id} className="block">
                <form className="notation__carte" onSubmit={(e) => soumettre(e, cible)}>
                  <fieldset className="notation__fieldset">
                    <legend className="notation__joueur">
                      {cible.avatarUrl && (
                        <img src={cible.avatarUrl} alt="" className="notation__avatar" />
                      )}
                      {cible.pseudo}
                    </legend>

                    <div className="notation__axes">
                      {AXES.map((axe) => {
                        const champId = `axe-${cible.id}-${axe.key}`;
                        return (
                          <div className="champ" key={axe.key}>
                            <label htmlFor={champId}>{axe.label}</label>
                            <span className="notation__curseur">
                              <input
                                id={champId}
                                type="range"
                                min={RATING_MIN}
                                max={RATING_MAX}
                                value={n.axes[axe.key]}
                                onChange={(e) =>
                                  reglerAxe(cible.id, axe.key, Number(e.target.value))
                                }
                              />
                              <span className="notation__val">{n.axes[axe.key]}</span>
                            </span>
                          </div>
                        );
                      })}

                      <div className="champ notation__fair">
                        <label htmlFor={`fairplay-${cible.id}`}>Fair-play</label>
                        <span className="notation__curseur">
                          <input
                            id={`fairplay-${cible.id}`}
                            type="range"
                            min={RATING_MIN}
                            max={RATING_MAX}
                            value={n.fairPlay}
                            onChange={(e) => reglerFairPlay(cible.id, Number(e.target.value))}
                          />
                          <span className="notation__val">{n.fairPlay}</span>
                        </span>
                      </div>
                    </div>

                    {erreursCible.length > 0 && (
                      <ul className="erreurs" role="alert">
                        {erreursCible.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    )}

                    <button type="submit">Valider la note de {cible.pseudo}</button>
                  </fieldset>
                </form>
              </li>
            );
          })}
        </ul>
      )}

      {retour}
    </section>
  );
}
