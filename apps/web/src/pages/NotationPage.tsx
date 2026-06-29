import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AXES,
  AXE_KEYS,
  RATING_MIN,
  RATING_MAX,
  createNoteSchema,
  type AxeKey,
} from "@actividom/shared";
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

/** Position du remplissage du curseur (0 → 100 %) pour une valeur 1..5. */
function remplissage(valeur: number): string {
  return `${((valeur - RATING_MIN) / (RATING_MAX - RATING_MIN)) * 100}%`;
}

/** Initiales (1–2 lettres) pour l'avatar de repli sans photo. */
function initiales(pseudo: string): string {
  return pseudo
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? "")
    .join("");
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
 *
 * Au succès, la card de la cible se transforme en confirmation (« carte mise à
 * jour ») puis s'efface en douceur avant d'être retirée de la liste.
 */
export function NotationPage() {
  const { id: seanceId } = useParams();
  const [cibles, setCibles] = useState<Inscrit[] | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, Notes>>({});
  const [erreurs, setErreurs] = useState<Record<string, string[]>>({});
  const [succes, setSucces] = useState<string | null>(null);
  // Cibles « partantes » : notées, en cours de retrait animé de la liste.
  const [partants, setPartants] = useState<Set<string>>(new Set());
  const minuteurs = useRef<ReturnType<typeof setTimeout>[]>([]);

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

  // Nettoie les minuteurs de retrait si la page se démonte avant la fin de l'anim.
  useEffect(() => () => minuteurs.current.forEach(clearTimeout), []);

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
      // confirme la mise à jour, on bascule la card en « partante » (retrait
      // animé : son bouton disparaît aussitôt), puis on la retire de la liste.
      setSucces(`Note enregistrée — carte de ${cible.pseudo} mise à jour.`);
      setPartants((prev) => new Set(prev).add(cible.id));
      const t = setTimeout(() => {
        setCibles((prev) => (prev ?? []).filter((c) => c.id !== cible.id));
        setPartants((prev) => {
          const s = new Set(prev);
          s.delete(cible.id);
          return s;
        });
      }, 420);
      minuteurs.current.push(t);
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
      <Link className="lien-retour" to={`/seances/${seanceId}`}>
        ← Retour à la séance
      </Link>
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
        <div className="vide">
          <span className="vide__emoji" aria-hidden="true">⚽</span>
          <strong>Personne à noter</strong>
          <span>Tout le monde est calibré — beau match !</span>
        </div>
      ) : (
        <ul className="notation">
          {cibles.map((cible) => {
            if (partants.has(cible.id)) {
              return (
                <li key={cible.id} className="notation__partie" aria-hidden="true">
                  <span className="notation__partie-check">✓</span>
                  Carte mise à jour
                </li>
              );
            }
            const n = notes[cible.id] ?? notesParDefaut();
            const erreursCible = erreurs[cible.id] ?? [];
            return (
              <li key={cible.id} className="notation__li">
                <form className="notation__carte" onSubmit={(e) => soumettre(e, cible)}>
                  <fieldset className="notation__fieldset">
                    <legend className="notation__joueur">
                      {cible.avatarUrl ? (
                        <img src={cible.avatarUrl} alt="" className="notation__avatar" />
                      ) : (
                        <span className="notation__avatar notation__avatar--initiales" aria-hidden="true">
                          {initiales(cible.pseudo)}
                        </span>
                      )}
                      <span className="notation__pseudo">{cible.pseudo}</span>
                    </legend>

                    <div className="notation__axes">
                      {AXES.map((axe) => {
                        const champId = `axe-${cible.id}-${axe.key}`;
                        const valeur = n.axes[axe.key];
                        return (
                          <div className="notation__champ" key={axe.key}>
                            <label htmlFor={champId}>{axe.label}</label>
                            <span className="notation__curseur">
                              <input
                                id={champId}
                                type="range"
                                min={RATING_MIN}
                                max={RATING_MAX}
                                value={valeur}
                                style={{ "--remplissage": remplissage(valeur) } as CSSProperties}
                                onChange={(e) =>
                                  reglerAxe(cible.id, axe.key, Number(e.target.value))
                                }
                              />
                              <span className="notation__val">{valeur}</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="notation__fair">
                      <div className="notation__fair-tete">
                        <span className="notation__fair-icone" aria-hidden="true">☀</span>
                        <label htmlFor={`fairplay-${cible.id}`}>Fair-play</label>
                        <span className="notation__fair-note">
                          n'entre pas dans la note globale
                        </span>
                      </div>
                      <span className="notation__curseur notation__curseur--fair">
                        <input
                          id={`fairplay-${cible.id}`}
                          type="range"
                          min={RATING_MIN}
                          max={RATING_MAX}
                          value={n.fairPlay}
                          style={{ "--remplissage": remplissage(n.fairPlay) } as CSSProperties}
                          onChange={(e) => reglerFairPlay(cible.id, Number(e.target.value))}
                        />
                        <span className="notation__val notation__val--fair">{n.fairPlay}</span>
                      </span>
                    </div>

                    {erreursCible.length > 0 && (
                      <ul className="erreurs" role="alert">
                        {erreursCible.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    )}

                    <button type="submit" className="notation__valider">
                      Valider la note de {cible.pseudo}
                    </button>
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
