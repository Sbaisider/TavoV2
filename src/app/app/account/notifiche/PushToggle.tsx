"use client";

import { useEffect, useState } from "react";
import styles from "../account.module.css";

/**
 * N6 — abilita/disabilita le notifiche push del browser corrente.
 * Flusso: registra il service worker → richiede il permesso Notification →
 * pushManager.subscribe con la chiave VAPID pubblica → POST della subscription.
 * Disattiva = unsubscribe lato browser + DELETE lato server.
 */

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

/** Converte la chiave VAPID (base64url) nel Uint8Array richiesto da subscribe(). */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalized);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State =
  | "loading"
  | "unsupported"
  | "unconfigured"
  | "denied"
  | "off"
  | "on"
  | "busy";

export default function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (typeof window === "undefined") return;
      const supported =
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;
      if (!supported) {
        if (!cancelled) setState("unsupported");
        return;
      }
      if (!VAPID_PUBLIC_KEY) {
        if (!cancelled) setState("unconfigured");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setState("denied");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (!cancelled) setState(sub ? "on" : "off");
      } catch {
        if (!cancelled) setState("off");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    setError(null);
    setState("busy");
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ??
        (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      });

      const res = await fetch("/api/me/push-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) throw new Error("save failed");
      setState("on");
    } catch (e) {
      console.error("[push] enable fallito", e);
      setError("Non è stato possibile attivare le notifiche push.");
      setState("off");
    }
  }

  async function disable() {
    setError(null);
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        const endpoint = sub.endpoint;
        // Server prima (e verifichiamo l'esito): se la DELETE fallisce restiamo
        // "on" e segnaliamo l'errore, evitando di mostrare "off" con la
        // subscription ancora attiva sul server. Solo dopo togliamo dal browser.
        const res = await fetch("/api/me/push-subscriptions", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ endpoint }),
        });
        if (!res.ok) throw new Error(`delete failed: ${res.status}`);
        await sub.unsubscribe();
      }
      setState("off");
    } catch (e) {
      console.error("[push] disable fallito", e);
      setError("Non è stato possibile disattivare le notifiche push.");
      setState("on");
    }
  }

  return (
    <section className={styles.card} aria-label="Notifiche push">
      <div className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>Notifiche push su questo dispositivo</h2>
          <p className={styles.cardDesc}>
            Ricevi una notifica del browser anche quando Tavò non è aperto. Vale solo per questo
            dispositivo e browser. I tipi di notifica seguono le preferenze qui sotto.
          </p>
        </div>
        {state === "on" ? (
          <span className={`${styles.profileBadge} ${styles.profileBadgeOk}`}>
            <span className={styles.profileBadgeDot} />
            Attive
          </span>
        ) : null}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        {state === "unsupported" ? (
          <p className={styles.cardDesc}>Questo browser non supporta le notifiche push.</p>
        ) : state === "unconfigured" ? (
          <p className={styles.cardDesc}>
            Notifiche push non configurate sul server (chiave VAPID mancante).
          </p>
        ) : state === "denied" ? (
          <p className={styles.cardDesc}>
            Permesso notifiche bloccato dal browser. Sbloccalo dalle impostazioni del sito per
            attivarle.
          </p>
        ) : state === "on" ? (
          <button type="button" className={styles.btnSecondary} onClick={disable}>
            Disattiva su questo dispositivo
          </button>
        ) : (
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={enable}
            disabled={state === "busy" || state === "loading"}
          >
            {state === "busy" ? "Attivazione…" : "Abilita notifiche push"}
          </button>
        )}
      </div>

      {error ? (
        <p className={styles.cardDesc} role="alert" style={{ color: "#f87171" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
