"use client";

import { useEffect, useState } from "react";
import styles from "./InstallPrompt.module.css";

/**
 * `BeforeInstallPromptEvent` non è ancora nei lib types standard di TypeScript:
 * lo dichiariamo qui. È emesso solo dai browser Chromium (Chrome/Edge/Android);
 * iOS Safari non lo emette, quindi su iOS il banner non comparirà (l'utente usa
 * "Aggiungi a Home" dal menu Condividi).
 */
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

const DISMISS_KEY = "tavo-install-dismissed";
// Dopo un "Non ora" aspettiamo 14 giorni prima di riproporre il banner.
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

function recentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

/**
 * Banner di installazione PWA (P1). Cattura `beforeinstallprompt`, blocca la
 * mini-infobar nativa di Chrome e mostra una UX custom "Installa Tavò" con
 * bottone che richiama `prompt()`. Montato una volta nello shell del layout.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    // Già installata (avviata in standalone) o rifiutata di recente: niente banner.
    if (window.matchMedia?.("(display-mode: standalone)").matches) return;
    if (recentlyDismissed()) return;

    function onBeforeInstall(e: Event) {
      e.preventDefault(); // blocca la mini-infobar nativa di Chrome
      setDeferred(e as BeforeInstallPromptEvent);
    }
    function onInstalled() {
      // Installazione riuscita: nascondi e azzera il cooldown.
      setDeferred(null);
      try {
        localStorage.removeItem(DISMISS_KEY);
      } catch {
        /* storage non disponibile */
      }
    }

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function handleInstall() {
    if (!deferred) return;
    setInstalling(true);
    try {
      await deferred.prompt();
      await deferred.userChoice;
      // Sia "accetta" che "rifiuta" consumano l'evento: Chrome non lo riemette
      // nella stessa sessione, quindi in ogni caso nascondiamo il banner.
      setDeferred(null);
    } finally {
      setInstalling(false);
    }
  }

  function handleDismiss() {
    setDeferred(null);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage non disponibile */
    }
  }

  if (!deferred) return null;

  return (
    <div role="dialog" aria-label="Installa Tavò" className={styles.banner}>
      <div className={styles.body}>
        <p className={styles.title}>Installa Tavò</p>
        <p className={styles.text}>
          Aggiungi l&apos;app alla home per accesso rapido, schermo intero e notifiche.
        </p>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          onClick={handleInstall}
          className={styles.btn}
          disabled={installing}
        >
          {installing ? "Apertura…" : "Installa"}
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className={styles.dismiss}
        >
          Non ora
        </button>
      </div>
    </div>
  );
}
