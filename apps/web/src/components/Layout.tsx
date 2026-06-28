import { NavLink, Outlet } from "react-router-dom";
import { InstallPrompt } from "./InstallPrompt.js";

/**
 * Liens de la barre de navigation, présents sur toutes les pages. Le détail
 * d'une séance (`/seances/:id`) n'y figure pas : il s'atteint depuis la liste
 * (lien sur un item) une fois P6.2 livrée.
 */
const NAV = [
  { to: "/", label: "Séances", end: true },
  { to: "/seances/nouvelle", label: "Créer une séance" },
  { to: "/terrains/nouveau", label: "Créer un terrain" },
  { to: "/profil", label: "Profil" },
  { to: "/alertes", label: "Alertes" },
];

/**
 * Coquille de mise en page commune : en-tête (logo + navigation) + zone de
 * contenu où React Router monte la page courante (`<Outlet />`).
 */
export function Layout() {
  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="logo" end>
          ⚽ SWE
        </NavLink>
        <nav className="nav" aria-label="Navigation principale">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                isActive ? "nav__link nav__link--active" : "nav__link"
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      <InstallPrompt />
    </div>
  );
}
