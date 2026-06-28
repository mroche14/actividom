// Setup commun des tests front.
// Enregistre les matchers `@testing-library/jest-dom` (ex. `toBeInTheDocument`)
// sur le `expect` de Vitest et leurs types. `@testing-library/react` nettoie
// automatiquement le DOM entre les tests (hooks globaux activés, cf. config).
import "@testing-library/jest-dom/vitest";

// jsdom n'implémente pas `window.matchMedia` ; plusieurs composants l'interrogent
// (ex. `InstallPrompt` pour détecter le mode `display-mode: standalone`). Stub
// minimal renvoyant « ne correspond pas » ; un test peut le surcharger localement.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
