import type { CapacitorConfig } from "@capacitor/cli";

// Enrobage Android natif de la PWA (ADR 0002). iOS natif non ciblé : sur iOS
// on s'appuie sur la PWA (push Web gratuites via « écran d'accueil »).
const config: CapacitorConfig = {
  appId: "com.actividom.app",
  appName: "Actividom",
  // Le build web de apps/web. Lancer `pnpm --filter @actividom/web build` avant `cap sync`.
  webDir: "../apps/web/dist",
  // Dev avec live-reload : décommenter et pointer vers le Vite du PC (IP locale).
  // server: { url: "http://192.168.1.20:5173", cleartext: true },
};

export default config;
