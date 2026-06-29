import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// PWA installable + Web Push (gratuit, marche aussi sur iOS via « écran d'accueil »).
// Voir ADR 0002.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        // `id` stable : ancre l'identité de la PWA à l'origine, indépendamment
        // de `start_url`. Sans lui, Chrome dérive l'identité de `start_url` ;
        // un futur changement de `start_url` re-minterait alors un NOUVEAU WebAPK
        // (perte de l'install existante). N.B. : ne corrige PAS le warning Play
        // Protect (targetSdk du WebAPK fixé par Google) — cf. ADR 0003.
        id: "/",
        name: "Actividom — Foot en Guadeloupe",
        short_name: "Actividom",
        description: "Trouve, organise et rejoins des séances de foot près de chez toi.",
        lang: "fr",
        theme_color: "#0a7d39",
        background_color: "#0b1f12",
        display: "standalone",
        start_url: "/",
        icons: [
          // `any` : affichées telles quelles (favicon, dialogue d'installation).
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          // `maskable` : Android applique son propre masque (cercle/squircle) ;
          // le contenu tient dans la zone de sécurité ⇒ pas d'icône rognée.
          { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    // En dev, MapLibre charge `pmtiles:///tiles/guadeloupe.pmtiles` same-origin
    // (:5173) ; on proxifie `/tiles` vers le Worker (:8787) qui sert le `.pmtiles`
    // depuis R2. Same-origin → pas de CORS sur les requêtes Range. En prod, front
    // et Worker seront sur des domaines distincts : le CORS Range sera traité en P9.
    proxy: {
      "/tiles": { target: "http://localhost:8787", changeOrigin: true },
    },
  },
});
