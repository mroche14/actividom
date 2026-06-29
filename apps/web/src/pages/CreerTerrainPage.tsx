import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import {
  COMMUNES_GUADELOUPE,
  ECLAIRAGE,
  NATURE_ACCES,
  createTerrainSchema,
  type Eclairage,
  type NatureAcces,
} from "@actividom/shared";
import { api } from "../lib/api.js";
import { labelEclairage, labelNatureAcces } from "../lib/seances.js";

/** Champ numérique vide → `NaN` (rejeté par zod), sinon sa valeur numérique. */
function toNum(valeur: string): number {
  return valeur.trim() === "" ? NaN : Number(valeur);
}

/**
 * Identifiant de champ du formulaire visé par une issue zod, pour afficher
 * l'erreur SOUS le bon champ. `coord` est un sous-objet ⇒ on cible `lat`/`lng`.
 * `null` ⇒ erreur de niveau formulaire (montrée dans le bandeau récapitulatif).
 */
function idChampTerrain(path: ReadonlyArray<string | number>): string | null {
  const [a, b] = path;
  if (a === "coord") return b === "lng" ? "lng" : "lat";
  return typeof a === "string" ? a : null;
}

/** Messages d'erreur FR, par champ (le texte brut de zod est en anglais). */
const MSG_CHAMP_TERRAIN: Record<string, string> = {
  nom: "Indique un nom entre 2 et 120 caractères.",
  lat: "Latitude attendue entre -90 et 90 (ex. 16.24).",
  lng: "Longitude attendue entre -180 et 180 (ex. -61.53).",
  commune: "Commune non reconnue.",
  natureAcces: "Choix d'accès invalide.",
  eclairage: "Choix d'éclairage invalide.",
  notes: "Notes trop longues (2000 caractères maximum).",
};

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
  // Erreurs par champ (teinte hibiscus + message sous le champ) et erreurs de
  // niveau formulaire (401, réseau…) regroupées dans le bandeau `role="alert"`.
  const [champErreurs, setChampErreurs] = useState<Record<string, string>>({});
  const [erreursGenerales, setErreursGenerales] = useState<string[]>([]);
  const [succes, setSucces] = useState<string | null>(null);
  // Aperçu (DataUrl) de la photo capturée. Capture + aperçu UNIQUEMENT : la
  // persistance/upload (R2) arrive en phase 2 (P10.2) ; pas de champ schéma ici.
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoErreur, setPhotoErreur] = useState<string | null>(null);

  const aDesErreurs =
    erreursGenerales.length > 0 || Object.keys(champErreurs).length > 0;

  /** `aria-describedby` d'un champ : son aide + son éventuelle erreur. */
  function decritPar(id: string): string {
    return champErreurs[id] ? `${id}-hint ${id}-erreur` : `${id}-hint`;
  }

  /**
   * Capture une photo du terrain via le plugin **Capacitor Camera**
   * (`Camera.getPhoto`). En NATIF (coquille Android) ouvre l'appareil photo via
   * l'intent système `IMAGE_CAPTURE` ; en WEB ouvre le sélecteur de fichier /
   * la webcam (PWA Elements). On demande un `DataUrl` ⇒ on l'affiche directement
   * en aperçu, sans rien envoyer au serveur (upload = P10.2).
   */
  async function prendrePhoto() {
    setPhotoErreur(null);
    try {
      const image = await Camera.getPhoto({
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Camera,
        quality: 80,
      });
      if (image.dataUrl) setPhoto(image.dataUrl);
    } catch {
      // Capture annulée / permission refusée / pas de capteur : non bloquant
      // (la photo est optionnelle, le formulaire reste utilisable sans elle).
      setPhotoErreur("Photo non capturée.");
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setChampErreurs({});
    setErreursGenerales([]);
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
      const champs: Record<string, string> = {};
      const generales: string[] = [];
      for (const issue of parsed.error.issues) {
        const id = idChampTerrain(issue.path);
        if (id) champs[id] ??= MSG_CHAMP_TERRAIN[id] ?? "Champ invalide.";
        else generales.push("Vérifie les informations saisies.");
      }
      setChampErreurs(champs);
      setErreursGenerales(generales);
      return;
    }

    try {
      await api.post("/api/terrains", parsed.data);
      setSucces("Terrain créé.");
      navigate("/");
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreursGenerales(["Connecte-toi pour créer un terrain."]);
      } else {
        setErreursGenerales(["Impossible de créer le terrain. Réessaie."]);
      }
    }
  }

  return (
    <section className="page page--formulaire">
      <h1>Créer un terrain</h1>
      <p className="form-intro">
        Ajoute un city, un stade ou un terrain libre à la carte Actividom — les autres
        joueurs pourront y organiser des séances.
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
          <legend className="form-groupe__titre">Identité</legend>
          <div className={`champ${champErreurs.nom ? " champ--erreur" : ""}`}>
            <label htmlFor="nom">Nom du terrain</label>
            <input
              id="nom"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              aria-invalid={champErreurs.nom ? true : undefined}
              aria-describedby={decritPar("nom")}
            />
            <p className="hint" id="nom-hint">
              Le nom courant du lieu, tel que les joueurs le connaissent.
            </p>
            {champErreurs.nom && (
              <p className="champ__erreur" id="nom-erreur">
                {champErreurs.nom}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Localisation</legend>
          <div className="form-grille-2">
            <div className={`champ${champErreurs.lat ? " champ--erreur" : ""}`}>
              <label htmlFor="lat">Latitude</label>
              <input
                id="lat"
                type="number"
                step="any"
                inputMode="decimal"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                aria-invalid={champErreurs.lat ? true : undefined}
                aria-describedby={decritPar("lat")}
              />
              <p className="hint" id="lat-hint">
                GPS décimal, ~16 en Guadeloupe.
              </p>
              {champErreurs.lat && (
                <p className="champ__erreur" id="lat-erreur">
                  {champErreurs.lat}
                </p>
              )}
            </div>

            <div className={`champ${champErreurs.lng ? " champ--erreur" : ""}`}>
              <label htmlFor="lng">Longitude</label>
              <input
                id="lng"
                type="number"
                step="any"
                inputMode="decimal"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                aria-invalid={champErreurs.lng ? true : undefined}
                aria-describedby={decritPar("lng")}
              />
              <p className="hint" id="lng-hint">
                GPS décimal, ~-61 en Guadeloupe.
              </p>
              {champErreurs.lng && (
                <p className="champ__erreur" id="lng-erreur">
                  {champErreurs.lng}
                </p>
              )}
            </div>
          </div>

          <div className={`champ${champErreurs.commune ? " champ--erreur" : ""}`}>
            <label htmlFor="commune">Commune</label>
            <select
              id="commune"
              value={commune}
              onChange={(e) => setCommune(e.target.value)}
              aria-invalid={champErreurs.commune ? true : undefined}
              aria-describedby={decritPar("commune")}
            >
              <option value="">— Aucune —</option>
              {COMMUNES_GUADELOUPE.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <p className="hint" id="commune-hint">
              Aide au filtrage par zone — facultatif.
            </p>
            {champErreurs.commune && (
              <p className="champ__erreur" id="commune-erreur">
                {champErreurs.commune}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Accès &amp; ambiance</legend>
          <div className="champ">
            <label htmlFor="natureAcces">Nature d'accès</label>
            <select
              id="natureAcces"
              value={natureAcces}
              onChange={(e) => setNatureAcces(e.target.value as NatureAcces)}
              aria-describedby="natureAcces-hint"
            >
              {NATURE_ACCES.map((n) => (
                <option key={n} value={n}>
                  {labelNatureAcces(n)}
                </option>
              ))}
            </select>
            <p className="hint" id="natureAcces-hint">
              Libre, sur accord du gardien, ou payant.
            </p>
          </div>

          <div className="champ">
            <label htmlFor="eclairage">Éclairage</label>
            <select
              id="eclairage"
              value={eclairage}
              onChange={(e) => setEclairage(e.target.value as Eclairage)}
              aria-describedby="eclairage-hint"
            >
              {ECLAIRAGE.map((ec) => (
                <option key={ec} value={ec}>
                  {labelEclairage(ec)}
                </option>
              ))}
            </select>
            <p className="hint" id="eclairage-hint">
              Détermine si le terrain est jouable le soir 🌙.
            </p>
          </div>
        </fieldset>

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Notes</legend>
          <div className={`champ${champErreurs.notes ? " champ--erreur" : ""}`}>
            <label htmlFor="notes">Notes (optionnel)</label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              aria-invalid={champErreurs.notes ? true : undefined}
              aria-describedby={decritPar("notes")}
            />
            <p className="hint" id="notes-hint">
              Surface, vestiaires, parking, ambiance… tout ce qui aide à venir.
            </p>
            {champErreurs.notes && (
              <p className="champ__erreur" id="notes-erreur">
                {champErreurs.notes}
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="form-groupe">
          <legend className="form-groupe__titre">Photo du terrain</legend>
          <div className="photo-zone">
            {photo ? (
              <figure className="photo-apercu">
                <img
                  className="apercu-photo"
                  src={photo}
                  alt="Aperçu de la photo du terrain"
                />
                <figcaption className="photo-apercu__note">
                  Aperçu local — enregistrement en phase 2.
                </figcaption>
              </figure>
            ) : (
              <div className="photo-vide" aria-hidden="true">
                <span className="photo-vide__icone">📷</span>
                <span>Aucune photo pour l'instant</span>
              </div>
            )}
            <button
              type="button"
              className="bouton-secondaire"
              onClick={prendrePhoto}
            >
              {photo ? "Reprendre la photo" : "Prendre une photo du terrain"}
            </button>
            <p className="hint" id="photo-hint">
              L'enregistrement de la photo arrivera en phase 2 (P10.2) — ici,
              capture et aperçu uniquement.
            </p>
            {photoErreur && (
              <p className="champ__erreur" aria-live="polite">
                {photoErreur}
              </p>
            )}
          </div>
        </fieldset>

        {succes && <p className="succes">{succes}</p>}

        <button type="submit" className="bouton--bloc">
          Créer le terrain
        </button>
      </form>
    </section>
  );
}
