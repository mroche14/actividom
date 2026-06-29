import { useState } from "react";
import { createPushSubscriptionSchema } from "@actividom/shared";
import { api } from "../lib/api.js";

/**
 * Bloc « Notifications push » des réglages d'alertes (route `/alertes`).
 * Permet d'activer les notifications du navigateur puis d'enregistrer
 * l'abonnement Web Push côté serveur :
 *
 *   1. `Notification.requestPermission()` — si refusé, on l'explique ;
 *   2. `navigator.serviceWorker.ready` (le SW est déjà enregistré par
 *      vite-plugin-pwa) ⇒ `pushManager.subscribe({ userVisibleOnly:true,
 *      applicationServerKey })` avec la clé VAPID **publique** servie par
 *      `GET /api/push/public-key` ;
 *   3. `POST /api/push/subscribe` persiste `{ endpoint, keys:{p256dh,auth} }`
 *      (schéma PARTAGÉ `createPushSubscriptionSchema`, validé avant l'envoi).
 *
 * Parcours iOS (ADR 0002) : le Web Push n'existe sur iPhone/iPad qu'en **PWA
 * installée**. Tant que l'app n'est pas sur l'écran d'accueil, on affiche les
 * instructions d'installation au lieu du bouton.
 *
 * HONNÊTETÉ : l'abonnement (permission → subscribe → POST) est réel et la
 * persistance est prouvée (P4.2). En revanche la **réception** d'un test
 * dépend de l'envoi Web Push serveur (VAPID + chiffrement RFC 8291), encore à
 * l'état d'OSSATURE (P4.6), et d'une session (login Q1) — d'où la mention « en
 * cours de finalisation » et l'absence de bouton « test » trompeur.
 */

/**
 * Convertit une clé VAPID en base64url (URL-safe, sans padding) vers le
 * `Uint8Array` attendu par `pushManager.subscribe({ applicationServerKey })`.
 */
function urlBase64ToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const brut = atob(base64);
  const sortie = new Uint8Array(brut.length);
  for (let i = 0; i < brut.length; i++) sortie[i] = brut.charCodeAt(i);
  return sortie;
}

/** Le navigateur expose-t-il l'API de notifications + service worker ? */
function pushSupporte(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "Notification" in window
  );
}

/** Plateforme iOS (iPhone/iPad/iPod), où le push n'existe qu'en PWA installée. */
function estIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent);
}

/** L'app tourne-t-elle déjà comme application installée (écran d'accueil) ? */
function estStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const displayMode = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayMode || iosStandalone;
}

export function NotificationsToggle() {
  const [supporte] = useState(pushSupporte);
  // iOS hors PWA : le push n'est pas disponible tant que l'app n'est pas
  // ajoutée à l'écran d'accueil (calculé une fois — l'UA ne change pas).
  const [iosNonInstalle] = useState(() => estIos() && !estStandalone());
  const [permission, setPermission] = useState<NotificationPermission | null>(() =>
    pushSupporte() ? Notification.permission : null,
  );
  const [abonne, setAbonne] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function activer() {
    setErreur(null);
    if (!supporte) return;

    // 1. Permission navigateur (geste utilisateur requis ⇒ au clic).
    let perm: NotificationPermission;
    try {
      perm = await Notification.requestPermission();
    } catch {
      setErreur("Impossible de demander la permission. Réessaie.");
      return;
    }
    setPermission(perm);
    // « denied » : le rendu affiche la branche « refusées » (source unique du
    // message). « default » : invite fermée sans choix ⇒ on ne fait rien.
    if (perm !== "granted") return;

    // 2. Abonnement Web Push.
    setEnCours(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api.get<{ publicKey: string }>("/api/push/public-key");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      // Forme standard d'une `PushSubscription` ⇒ payload du schéma partagé.
      const json = sub.toJSON();
      const payload = {
        endpoint: sub.endpoint,
        keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
      };
      const parsed = createPushSubscriptionSchema.safeParse(payload);
      if (!parsed.success) {
        setErreur("Abonnement illisible. Réessaie.");
        return;
      }

      // 3. Persistance serveur (authentifiée par cookie de session).
      await api.post("/api/push/subscribe", parsed.data);
      setAbonne(true);
    } catch (err) {
      if (err instanceof Error && err.message.includes("401")) {
        setErreur("Connecte-toi pour activer les notifications.");
      } else {
        setErreur("Impossible d'activer les notifications. Réessaie.");
      }
    } finally {
      setEnCours(false);
    }
  }

  return (
    <section className="notifs" aria-label="Notifications push">
      <h2>Notifications</h2>

      {iosNonInstalle ? (
        <p className="hint">
          Sur iPhone/iPad, ajoute d'abord Actividom à ton écran d'accueil
          (<strong>Partager</strong> → <strong>« Sur l'écran d'accueil »</strong>),
          puis reviens activer les notifications.
        </p>
      ) : !supporte ? (
        <p className="hint">Ton navigateur ne gère pas les notifications push.</p>
      ) : permission === "denied" ? (
        <p className="hint">
          Notifications refusées. Autorise-les dans les réglages de ton navigateur
          pour être prévenu des séances.
        </p>
      ) : abonne ? (
        <p className="succes">
          Notifications activées. Tu seras prévenu des séances près de chez toi.
        </p>
      ) : (
        <>
          <p className="hint">
            Active les notifications pour être prévenu dès qu'une séance ouvre près
            de chez toi.
          </p>
          <button type="button" className="notifs__bouton" onClick={activer} disabled={enCours}>
            {enCours ? "Activation…" : "Activer les notifications"}
          </button>
        </>
      )}

      {erreur && (
        <p className="erreur" role="alert">
          {erreur}
        </p>
      )}

      {/* Honnêteté : l'envoi réel (et donc la réception d'un test) dépend de
          l'envoi Web Push serveur (P4.6) et d'une session — pas encore livré. */}
      <p className="hint notifs__note">
        La livraison des notifications est en cours de finalisation côté serveur.
      </p>
    </section>
  );
}
