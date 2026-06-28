import { Link } from "react-router-dom";

/** Route 404 (catch-all `*`). */
export function NotFoundPage() {
  return (
    <section className="page">
      <h1>Page introuvable</h1>
      <p className="hint">Cette page n'existe pas (ou plus).</p>
      <p>
        <Link to="/">← Retour aux séances</Link>
      </p>
    </section>
  );
}
