"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import styles from "./VerificationBanner.module.css";

export function VerificationBanner() {
  const [state, setState] = useState<"loading" | "show" | "hide" | "sent">("loading");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => res.json())
      .then((json) => {
        if (json.ok && json.data && json.data.emailVerified === false) {
          setState("show");
        } else {
          setState("hide");
        }
      })
      .catch(() => setState("hide"));
  }, []);

  async function handleResend() {
    setSending(true);
    try {
      const res = await fetch("/api/auth/email/resend", { method: "POST", credentials: "include" });
      const json = await res.json();
      if (json.ok) setState("sent");
    } finally {
      setSending(false);
    }
  }

  if (state === "loading" || state === "hide") return null;

  return (
    <div role="region" aria-label="Verifica email" className={styles.banner}>
      <p className={styles.text}>
        {state === "sent"
          ? "Email inviata. Controlla la casella di posta."
          : "Verifica email per sbloccare tutte le funzioni (affiliazione, richieste di accesso, impostazioni di sicurezza)."}
      </p>
      <div className={styles.actions}>
        {state === "sent" ? (
          <Link href="/verifica-email" className={styles.link}>
            Pagina verifica
          </Link>
        ) : (
          <>
            <button
              type="button"
              onClick={handleResend}
              className={styles.btn}
              disabled={sending}
            >
              {sending ? "Invio…" : "Invia email"}
            </button>
            <Link href="/verifica-email" className={styles.link}>
              Maggiori informazioni
            </Link>
            <Link href="/impostazioni/sicurezza" className={styles.link}>
              Impostazioni sicurezza
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
