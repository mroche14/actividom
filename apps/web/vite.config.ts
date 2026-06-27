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
        name: "SWE — Foot en Guadeloupe",
        short_name: "SWE",
        description: "Trouve, organise et rejoins des séances de foot près de chez toi.",
        lang: "fr",
        theme_color: "#0a7d39",
        background_color: "#0b1f12",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
  ],
  server: { port: 5173 },
});
