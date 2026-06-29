/**
 * Test RTL du bloc « Notifications push » (cœur du « Fait quand » P7.2 côté UI :
 * l'utilisateur peut ACTIVER les notifications ; la livraison réelle d'un test
 * dépend de l'envoi Web Push serveur — P4.6 — et d'une session, hors de ce test).
 *
 * On MOCKE `api` (aucun réseau) et on STUBE les API navigateur absentes de jsdom :
 *   - `Notification` (+ `requestPermission`) via `vi.stubGlobal` ;
 *   - `navigator.serviceWorker.ready` ⇒ `{ pushManager: { subscribe } }` ;
 *   - `matchMedia` est déjà stubé globalement (`src/test/setup.ts`, matches:false).
 *
 * Cas couverts :
 *   - ACTIVER (cœur) : permission « granted » + subscribe ⇒ `GET /public-key`
 *     puis `POST /subscribe` 1× avec un payload `createPushSubscriptionSchema`
 *     conforme ⇒ message « activées ».
 *   - PERMISSION REFUSÉE : « denied » ⇒ message de refus, ni subscribe ni POST.
 *   - 401 : `api.post` rejette `Error("API 401")` ⇒ « connecte-toi ».
 *   - iOS HORS PWA : UA iPhone + non-standalone ⇒ instructions « écran d'accueil »,
 *     pas de bouton, aucun subscribe.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPushSubscriptionSchema } from "@actividom/shared";
import { NotificationsToggle } from "./NotificationsToggle.js";
import { api } from "../lib/api.js";

vi.mock("../lib/api.js", () => ({
  api: { get: vi.fn(), post: vi.fn(), del: vi.fn() },
}));
const mockGet = api.get as unknown as Mock;
const mockPost = api.post as unknown as Mock;

// Clé VAPID publique d'exemple (base64url) — décodable par `atob` sans erreur.
const PUBLIC_KEY =
  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8";

// Forme standard d'une `PushSubscription` renvoyée par `pushManager.subscribe`.
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";
function fauxAbonnement() {
  return {
    endpoint: ENDPOINT,
    toJSON: () => ({
      endpoint: ENDPOINT,
      keys: { p256dh: "p256dh-de-test", auth: "auth-de-test" },
    }),
  };
}

const uaOriginal = navigator.userAgent;

function definirUserAgent(ua: string) {
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
}

/** Stube `Notification` : permission courante + valeur résolue de `requestPermission`. */
function stubNotification(permission: NotificationPermission, demande: NotificationPermission) {
  vi.stubGlobal("Notification", {
    permission,
    requestPermission: vi.fn().mockResolvedValue(demande),
  });
}

/** Stube `navigator.serviceWorker.ready` ⇒ `{ pushManager: { subscribe } }`. */
function stubServiceWorker(subscribe: Mock) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager: { subscribe } }) },
  });
}

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
  // UA desktop par défaut (les tests iOS le surchargent).
  definirUserAgent("Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36");
});

afterEach(() => {
  Object.defineProperty(navigator, "userAgent", { value: uaOriginal, configurable: true });
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NotificationsToggle", () => {
  it("active : permission accordée ⇒ subscribe + POST /api/push/subscribe conforme au schéma", async () => {
    stubNotification("default", "granted");
    const subscribe = vi.fn().mockResolvedValue(fauxAbonnement());
    stubServiceWorker(subscribe);
    mockGet.mockResolvedValue({ publicKey: PUBLIC_KEY });
    mockPost.mockResolvedValue({ ok: true });

    render(<NotificationsToggle />);
    await userEvent.click(screen.getByRole("button", { name: /activer les notifications/i }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    // La clé publique VAPID est demandée, puis l'abonnement est souscrit.
    expect(mockGet).toHaveBeenCalledWith("/api/push/public-key");
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true }),
    );

    // Le POST porte un payload conforme au schéma PARTAGÉ.
    const [chemin, payload] = mockPost.mock.calls[0]!;
    expect(chemin).toBe("/api/push/subscribe");
    expect(payload).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: "p256dh-de-test", auth: "auth-de-test" },
    });
    expect(createPushSubscriptionSchema.safeParse(payload).success).toBe(true);

    expect(await screen.findByText(/activées/i)).toBeInTheDocument();
  });

  it("permission refusée ⇒ message de refus, ni subscribe ni POST", async () => {
    stubNotification("default", "denied");
    const subscribe = vi.fn();
    stubServiceWorker(subscribe);
    mockGet.mockResolvedValue({ publicKey: PUBLIC_KEY });

    render(<NotificationsToggle />);
    await userEvent.click(screen.getByRole("button", { name: /activer les notifications/i }));

    expect(await screen.findByText(/refus/i)).toBeInTheDocument();
    expect(subscribe).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("401 à l'abonnement ⇒ « connecte-toi pour activer les notifications »", async () => {
    stubNotification("default", "granted");
    const subscribe = vi.fn().mockResolvedValue(fauxAbonnement());
    stubServiceWorker(subscribe);
    mockGet.mockResolvedValue({ publicKey: PUBLIC_KEY });
    mockPost.mockRejectedValue(new Error("API 401"));

    render(<NotificationsToggle />);
    await userEvent.click(screen.getByRole("button", { name: /activer les notifications/i }));

    expect(
      await screen.findByText(/connecte-toi pour activer les notifications/i),
    ).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("iOS hors PWA ⇒ instructions « écran d'accueil », pas de bouton ni subscribe", () => {
    definirUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    const subscribe = vi.fn();
    stubServiceWorker(subscribe);
    stubNotification("default", "granted");

    render(<NotificationsToggle />);

    // Sans PWA installée, le push iOS n'existe pas ⇒ on guide vers l'installation.
    expect(screen.getByText(/ajoute d'abord Actividom/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /activer les notifications/i }),
    ).not.toBeInTheDocument();
    expect(subscribe).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });
});
