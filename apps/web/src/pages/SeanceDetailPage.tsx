import { Link, useParams } from "react-router-dom";

/** Détail d'une séance (route `/seances/:id`). Coquille : titre + id de l'URL. */
export function SeanceDetailPage() {
  const { id } = useParams();
  return (
    <section className="page">
      <h1>Détail de la séance</h1>
      <p>
        Identifiant : <code>{id}</code>
      </p>
      <p className="hint">
        Jauge, éclairage, inscrits et distance s'afficheront ici en P6.2.
      </p>
      <p>
        <Link to="/">← Retour aux séances</Link>
      </p>
    </section>
  );
}
