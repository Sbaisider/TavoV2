"use client";

import { useState } from "react";
import styles from "../personal.module.css";

/**
 * QR ingresso per un'iscrizione approvata: bottone «Mostra QR» → modale con
 * QR (data URL dal server) + codice leggibile. Il codice viene generato lazy
 * lato server se mancante (entry approvate prima della migration 0053).
 */
export function EntryQrButton({ entryId }: { entryId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<
    | { phase: "idle" }
    | { phase: "loading" }
    | { phase: "error"; message: string }
    | { phase: "ready"; code: string; qrDataUrl: string }
  >({ phase: "idle" });

  async function openQr() {
    setOpen(true);
    if (state.phase === "ready") return;
    setState({ phase: "loading" });
    try {
      const res = await fetch(`/api/me/pr-list-entries/${entryId}/qr`, {
        credentials: "include",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.data?.qrDataUrl) {
        setState({ phase: "ready", code: json.data.code as string, qrDataUrl: json.data.qrDataUrl as string });
      } else {
        setState({ phase: "error", message: json?.error?.message ?? "QR non disponibile" });
      }
    } catch {
      setState({ phase: "error", message: "Errore di rete" });
    }
  }

  return (
    <>
      <button type="button" className={styles.btnPrimary} onClick={() => void openQr()}>
        Mostra QR ingresso
      </button>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="QR ingresso"
          style={{
            position: "fixed",
            inset: 0,
            background: "color-mix(in srgb, black 60%, transparent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 60,
            padding: 16,
          }}
          onClick={() => setOpen(false)}
        >
          <div
            style={{
              background: "var(--bg, #fff)",
              border: "1px solid var(--line, #ddd)",
              borderRadius: 12,
              padding: 24,
              width: "min(340px, 100%)",
              textAlign: "center",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {state.phase === "loading" || state.phase === "idle" ? (
              <p>Caricamento…</p>
            ) : state.phase === "error" ? (
              <p role="alert">{state.message}</p>
            ) : (
              <>
                {/* Data URL PNG generato server-side: <img> semplice, niente next/image. */}
                <img
                  src={state.qrDataUrl}
                  alt={`QR ingresso, codice ${state.code}`}
                  style={{ width: 220, height: 220, imageRendering: "pixelated", background: "#fff", borderRadius: 8 }}
                />
                <p
                  style={{
                    marginTop: 12,
                    fontSize: 22,
                    fontWeight: 700,
                    letterSpacing: "0.18em",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {state.code}
                </p>
                <p style={{ fontSize: 13, opacity: 0.7 }}>
                  Mostra questo codice all&apos;ingresso. Vale per una sola entrata.
                </p>
              </>
            )}
            <button
              type="button"
              className={styles.btnPrimary}
              style={{ marginTop: 12 }}
              onClick={() => setOpen(false)}
            >
              Chiudi
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
