import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AuthErreur, connexion, inscription } from "../lib/auth.js";

type Mode = "connexion" | "inscription";

/**
 * Page de connexion (route `/connexion`, P1.4) — e-mail + mot de passe.
 *
 * Deux modes basculables : se connecter à un compte existant, ou en créer un
 * (l'inscription ouvre la session directement, pas de vérification d'e-mail à ce
 * stade). Au succès on redirige vers `/profil` (la carte du joueur). Le jeton de
 * session est capté et stocké par `lib/auth.ts` ; les pages authentifiées
 * (créer séance, noter, alertes) l'enverront automatiquement via `api.ts`.
 *
 * Google arrivera en complément (ROADMAP M1) ; ici on livre la voie e-mail qui
 * suffit à tester tous les flux authentifiés.
 */
export function ConnexionPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("connexion");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const estInscription = mode === "inscription";

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      if (estInscription) {
        await inscription(email.trim(), motDePasse, nom.trim() || email.trim());
      } else {
        await connexion(email.trim(), motDePasse);
      }
      navigate("/profil");
    } catch (err) {
      setErreur(messageErreur(err, estInscription));
    } finally {
      setEnCours(false);
    }
  }

  function basculer() {
    setMode(estInscription ? "connexion" : "inscription");
    setErreur(null);
  }

  return (
    <section className="page page--connexion">
      <h1>{estInscription ? "Créer un compte" : "Se connecter"}</h1>
      <p className="hint">
        {estInscription
          ? "Choisis un e-mail et un mot de passe (8 caractères minimum)."
          : "Connecte-toi avec ton e-mail et ton mot de passe."}
      </p>

      <form className="formulaire" onSubmit={soumettre} noValidate>
        {estInscription && (
          <label className="champ">
            <span>Nom</span>
            <input
              type="text"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              autoComplete="name"
              placeholder="Ton pseudo"
            />
          </label>
        )}

        <label className="champ">
          <span>E-mail</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>

        <label className="champ">
          <span>Mot de passe</span>
          <input
            type="password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            autoComplete={estInscription ? "new-password" : "current-password"}
            minLength={8}
            required
          />
        </label>

        {erreur && (
          <p className="erreur" role="alert">
            {erreur}
          </p>
        )}

        <button type="submit" className="bouton bouton--bloc" disabled={enCours}>
          {enCours
            ? "Un instant…"
            : estInscription
              ? "Créer mon compte"
              : "Se connecter"}
        </button>
      </form>

      <p className="connexion__bascule">
        {estInscription ? "Tu as déjà un compte ?" : "Pas encore de compte ?"}{" "}
        <button type="button" className="lien-action" onClick={basculer}>
          {estInscription ? "Se connecter" : "Créer un compte"}
        </button>
      </p>
    </section>
  );
}

/** Traduit l'erreur d'auth en message FR actionnable selon le statut HTTP. */
function messageErreur(err: unknown, estInscription: boolean): string {
  if (err instanceof AuthErreur) {
    if (err.statut === 401) return "E-mail ou mot de passe incorrect.";
    if (err.statut === 422 || err.statut === 400) {
      return estInscription
        ? "Création impossible : e-mail déjà utilisé ou mot de passe trop court (8 caractères minimum)."
        : "Requête invalide. Vérifie tes informations.";
    }
    return err.message || "Une erreur est survenue.";
  }
  return "Connexion impossible. Vérifie ta connexion et réessaie.";
}
