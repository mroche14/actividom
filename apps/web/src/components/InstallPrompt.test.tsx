/**
 * Test du bandeau d'installation PWA (le « Fait quand » de P7.1 côté UI).
 * Couvre les deux parcours + le masquage en mode installé :
 *  1. Android/Chrome : `beforeinstallprompt` ⇒ le bouton « Installer l'app »
 *     apparaît ; un clic appelle `event.prompt()` (l'invite native).
 *  2. iOS/Safari : pas de `beforeinstallprompt` ⇒ instructions « Sur l'écran
 *     d'accueil » (et AUCUN bouton, car l'invite programmatique n'existe pas).
 *  3. App déjà installée (`display-mode: standalone`) ⇒ rien ne s'affiche.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstallPrompt } from "./InstallPrompt.js";

/** Faux événement `beforeinstallprompt` avec un `prompt()` espionnable. */
function fauxBeforeInstall() {
  const event = new Event("beforeinstallprompt") as Event & {
    prompt: ReturnType<typeof vi.fn>;
    userChoice: Promise<{ outcome: string; platform: string }>;
  };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
  return event;
}

const uaOriginal = navigator.userAgent;
const matchMediaOriginal = window.matchMedia;

function definirUserAgent(ua: string) {
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
}

afterEach(() => {
  Object.defineProperty(navigator, "userAgent", { value: uaOriginal, configurable: true });
  window.matchMedia = matchMediaOriginal;
  vi.restoreAllMocks();
});

describe("InstallPrompt", () => {
  it("affiche le bouton après beforeinstallprompt et appelle prompt() au clic", async () => {
    const user = userEvent.setup();
    render(<InstallPrompt />);

    // Tant que le navigateur n'a pas signalé l'installabilité : rien.
    expect(screen.queryByRole("button", { name: /installer l'app/i })).not.toBeInTheDocument();

    const event = fauxBeforeInstall();
    act(() => {
      window.dispatchEvent(event);
    });

    const bouton = await screen.findByRole("button", { name: /installer l'app/i });
    await user.click(bouton);

    expect(event.prompt).toHaveBeenCalledTimes(1);
    // Après l'invite, l'événement est consommé ⇒ le bouton disparaît.
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /installer l'app/i })).not.toBeInTheDocument(),
    );
  });

  it("affiche les instructions iOS (sans bouton) sur iPhone", () => {
    definirUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    render(<InstallPrompt />);

    expect(screen.getByText(/partager/i)).toBeInTheDocument();
    expect(screen.getByText(/sur l'écran d'accueil/i)).toBeInTheDocument();
    // Pas d'invite programmatique sur iOS ⇒ aucun bouton « Installer l'app ».
    expect(screen.queryByRole("button", { name: /installer l'app/i })).not.toBeInTheDocument();
  });

  it("ne s'affiche pas si l'app tourne déjà en mode installé", () => {
    // `display-mode: standalone` ⇒ l'app est déjà installée.
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;

    const { container } = render(<InstallPrompt />);
    // Même un beforeinstallprompt ne doit rien afficher en mode installé.
    act(() => {
      window.dispatchEvent(fauxBeforeInstall());
    });
    expect(container).toBeEmptyDOMElement();
  });
});
