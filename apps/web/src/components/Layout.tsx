import { useEffect, useRef, useState } from "react";
import { NavLink, Link, Outlet, useLocation } from "react-router-dom";
import { InstallPrompt } from "./InstallPrompt.js";

/**
 * Icônes de navigation : petits SVG inline (stroke `currentColor`, légers, pas de
 * dépendance). `aria-hidden` car le libellé texte de l'onglet porte le nom
 * accessible.
 */
type IconProps = { className?: string };
const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function IconSeances(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
      <path d="M3 9h18M8 2.5v4M16 2.5v4" />
      <path d="M7.5 13.5h4M7.5 17h7" />
    </svg>
  );
}
function IconCarte(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
function IconPlus(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
function IconProfil(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </svg>
  );
}
function IconAlertes(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M18 8a6 6 0 1 0-12 0c0 6-2.5 8-2.5 8h17S18 14 18 8Z" />
      <path d="M10 21h4" />
    </svg>
  );
}
function IconBallon(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7 3 2.2-1.1 3.6h-3.8L9 9.2 12 7Z" />
      <path d="m12 7 0-4M19 9.2l3.5-1.4M5 9.2 1.5 7.8M9.7 19.3 8 22.6M14.3 19.3 16 22.6" />
    </svg>
  );
}
function IconPin(_: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

/**
 * Coquille de mise en page commune : top bar mince (wordmark) + zone de contenu
 * (`<Outlet />`) + **barre d'onglets EN BAS** (navigation principale, app-native).
 *
 * Onglets : Séances · Carte · **Créer (FAB central)** · Profil · Alertes. « Séances »
 * et « Carte » partagent la page `/` (carte en tête + liste) ; « Carte » cible
 * l'ancre `#carte` et porte l'état actif via le hash. Le FAB « Créer » ouvre un
 * petit menu (Créer une séance / Créer un terrain) — les libellés des liens sont
 * stables (contrat des tests RTL, cf. App.test.tsx).
 */
export function Layout() {
  const location = useLocation();
  const [menuOuvert, setMenuOuvert] = useState(false);
  const fabRef = useRef<HTMLButtonElement>(null);

  // Ferme le menu à chaque changement de route (après navigation depuis un item).
  useEffect(() => {
    setMenuOuvert(false);
  }, [location.pathname]);

  // Ferme le menu sur Échap (et rend le focus au FAB).
  useEffect(() => {
    if (!menuOuvert) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOuvert(false);
        fabRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOuvert]);

  const surAccueil = location.pathname === "/";
  const carteActive = surAccueil && location.hash === "#carte";
  const seancesActif = surAccueil && !carteActive;

  return (
    <div className="app">
      <header className="appbar">
        <NavLink to="/" className="logo" end>
          <img
            className="logo__img"
            src="/logo-swe.svg"
            alt=""
            aria-hidden="true"
            width="28"
            height="28"
          />
          Actividom
        </NavLink>
      </header>

      <main>
        <Outlet />
      </main>

      <nav className="tabbar" aria-label="Navigation principale">
        <Link
          to="/"
          className={"tabbar__item" + (seancesActif ? " is-actif" : "")}
          aria-current={seancesActif ? "page" : undefined}
        >
          <IconSeances />
          <span className="tabbar__label">Séances</span>
        </Link>

        <Link
          to="/#carte"
          className={"tabbar__item" + (carteActive ? " is-actif" : "")}
          aria-current={carteActive ? "page" : undefined}
        >
          <IconCarte />
          <span className="tabbar__label">Carte</span>
        </Link>

        {/* FAB central « Créer » + menu d'actions. */}
        <div className="creer">
          {menuOuvert && (
            <>
              <button
                type="button"
                className="creer__voile"
                aria-label="Fermer le menu de création"
                onClick={() => setMenuOuvert(false)}
              />
              <div className="creer__menu">
                <Link to="/seances/nouvelle" className="creer__item">
                  <IconBallon />
                  Créer une séance
                </Link>
                <Link to="/terrains/nouveau" className="creer__item">
                  <IconPin />
                  Créer un terrain
                </Link>
              </div>
            </>
          )}
          <button
            ref={fabRef}
            type="button"
            className="creer__fab"
            aria-label="Créer"
            aria-haspopup="true"
            aria-expanded={menuOuvert}
            onClick={() => setMenuOuvert((v) => !v)}
          >
            <IconPlus />
            {/* Libellé visible uniquement en nav latérale (desktop ≥1024px) ;
                le nom accessible reste « Créer » via aria-label en toutes tailles. */}
            <span className="creer__label">Créer</span>
          </button>
        </div>

        <NavLink
          to="/profil"
          className={({ isActive }) => "tabbar__item" + (isActive ? " is-actif" : "")}
        >
          <IconProfil />
          <span className="tabbar__label">Profil</span>
        </NavLink>

        <NavLink
          to="/alertes"
          className={({ isActive }) => "tabbar__item" + (isActive ? " is-actif" : "")}
        >
          <IconAlertes />
          <span className="tabbar__label">Alertes</span>
        </NavLink>
      </nav>

      <InstallPrompt />
    </div>
  );
}
