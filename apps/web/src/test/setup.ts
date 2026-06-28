// Setup commun des tests front.
// Enregistre les matchers `@testing-library/jest-dom` (ex. `toBeInTheDocument`)
// sur le `expect` de Vitest et leurs types. `@testing-library/react` nettoie
// automatiquement le DOM entre les tests (hooks globaux activés, cf. config).
import "@testing-library/jest-dom/vitest";
