import { useEffect, useState } from "react";

/**
 * Bandeau d'aide à l'installation de la PWA, présent sur toutes les pages
 * (monté dans le `Layout`). Deux parcours selon la plateforme :
 *
 * - **Android / Chrome / Edge** : le navigateur émet `beforeinstallprompt`
 *   quand l'app est installable. On l'intercepte (`preventDefault`) pour
 *   piloter NOUS-MÊMES le moment de l'invite, puis un bouton « Installer
 *   l'app » appelle `event.prompt()` (l'invite native ne peut être déclenchée
 *   que par un geste utilisateur).
 * - **iOS / Safari** : pas de `beforeinstallprompt` (ADR 0002). On affiche les
 *   instructions « Ajouter à l'écran d'accueil » (Partager → Sur l'écran
 *   d'accueil).
 *
 * Le bandeau se cache si l'app tourne déjà en mode installé
 * (`display-mode: standalone`, ou `navigator.standalone` sur iOS) ou après
 * une installation réussie (`appinstalled`).
 */

/** Événement non encore standardisé côté lib TS DOM ; on le décrit ici. */
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

/** L'app tourne-t-elle déjà comme application installée ? */
function estInstallee(): boolean {
  if (typeof window === "undefined") return false;
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  // iOS Safari expose un booléen non standard sur `navigator`.
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

/** Plateforme iOS (iPhone/iPad/iPod), y compris iPad récent qui se présente en Mac tactile. */
function estIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return /iphone|ipad|ipod/i.test(ua) || iPadOs;
}

export function InstallPrompt() {
  const [invite, setInvite] = useState<BeforeInstallPromptEvent | null>(null);
  const [installee, setInstallee] = useState(estInstallee);
  const [ferme, setFerme] = useState(false);
  // Calculé une fois : le user-agent ne change pas au cours d'une session.
  const [ios] = useState(estIos);

  useEffect(() => {
    function onBeforeInstall(e: Event) {
      // Empêche l'invite automatique du navigateur ; on la déclenchera au clic.
      e.preventDefault();
      setInvite(e as BeforeInstallPromptEvent);
    }
    function onInstalled() {
      setInstallee(true);
      setInvite(null);
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Déjà installée, fermée par l'utilisateur, ou rien à proposer (ni invite
  // Android disponible, ni parcours iOS) ⇒ on n'affiche rien.
  if (installee || ferme) return null;
  if (!invite && !ios) return null;

  async function installer() {
    if (!invite) return;
    await invite.prompt();
    // Quel que soit le choix, l'invite n'est utilisable qu'une fois : on l'oublie.
    setInvite(null);
  }

  return (
    <aside className="install" aria-label="Installer l'application">
      <span className="install__icone" aria-hidden="true">⚽</span>
      <div className="install__corps">
        <p className="install__titre">Installe Actividom</p>
        {invite ? (
          <p className="install__texte">
            Ajoute l'app à ton écran d'accueil — accès rapide, même hors-ligne.
          </p>
        ) : (
          // Parcours iOS : pas d'invite programmatique possible.
          <p className="install__texte">
            Touche <strong>Partager</strong> puis{" "}
            <strong>« Sur l'écran d'accueil »</strong>.
          </p>
        )}
      </div>
      {invite && (
        <button type="button" className="install__bouton" onClick={installer}>
          Installer l'app
        </button>
      )}
      <button
        type="button"
        className="install__fermer"
        aria-label="Masquer"
        onClick={() => setFerme(true)}
      >
        ×
      </button>
    </aside>
  );
}
