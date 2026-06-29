import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout.js";
import { SeancesListPage } from "./pages/SeancesListPage.js";
import { SeanceDetailPage } from "./pages/SeanceDetailPage.js";
import { NotationPage } from "./pages/NotationPage.js";
import { CreerSeancePage } from "./pages/CreerSeancePage.js";
import { CreerTerrainPage } from "./pages/CreerTerrainPage.js";
import { ProfilPage } from "./pages/ProfilPage.js";
import { ConnexionPage } from "./pages/ConnexionPage.js";
import { AlertesPage } from "./pages/AlertesPage.js";
import { DemoCartePage } from "./pages/DemoCartePage.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";

/**
 * Table de routes de l'application. Toutes les pages partagent le `Layout`
 * (en-tête + navigation). Monté sous `<BrowserRouter>` en prod (`main.tsx`) et
 * sous `<MemoryRouter>` en test (`App.test.tsx`) — d'où l'absence de routeur ici.
 *
 * Les segments statiques (`seances/nouvelle`, `terrains/nouveau`) priment sur le
 * segment dynamique (`seances/:id`) quel que soit l'ordre : React Router classe
 * les routes par spécificité.
 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<SeancesListPage />} />
        <Route path="seances/nouvelle" element={<CreerSeancePage />} />
        <Route path="seances/:id" element={<SeanceDetailPage />} />
        <Route path="seances/:id/noter" element={<NotationPage />} />
        <Route path="terrains/nouveau" element={<CreerTerrainPage />} />
        <Route path="profil" element={<ProfilPage />} />
        <Route path="connexion" element={<ConnexionPage />} />
        <Route path="alertes" element={<AlertesPage />} />
        {/* Démo de la carte signature, montée en développement uniquement. */}
        {import.meta.env.DEV && (
          <Route path="demo/carte" element={<DemoCartePage />} />
        )}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
