"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";

/**
 * Scansione QR ingresso con la fotocamera (check-in cassa da telefono/tablet).
 *
 * Doppio motore di decodifica:
 *   1. BarcodeDetector nativo se disponibile (Android Chrome, Chrome/Edge
 *      desktop) — veloce, accelerato dal browser, niente bundle extra.
 *   2. Fallback jsQR (import dinamico) dove il nativo manca (Safari iOS,
 *      Firefox) — così «da telefono» funziona su tutti i dispositivi.
 *
 * Il QR del cliente contiene solo il codice ingresso (8 char): al primo match
 * fermiamo la fotocamera e passiamo il codice a `onDetect`, che fa il check-in.
 */

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<DetectedBarcode[]> };
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

function getBarcodeDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

export function QrScanButton({
  onDetect,
  disabled,
}: {
  onDetect: (code: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  // Una volta agganciato un codice non lo rileggiamo: evita doppi check-in.
  const lockedRef = useRef(false);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    stop();
    setOpen(false);
  }, [stop]);

  const handleHit = useCallback(
    (raw: string) => {
      const code = raw.trim().toUpperCase();
      if (!code || lockedRef.current) return;
      lockedRef.current = true;
      stop();
      setOpen(false);
      onDetect(code);
    },
    [onDetect, stop]
  );

  useEffect(() => {
    if (!open) return;
    lockedRef.current = false;
    setError(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Fotocamera non disponibile (serve HTTPS). Digita il codice o usa un lettore QR.");
      return;
    }

    let cancelled = false;
    const detector = getBarcodeDetectorCtor();
    const nativeDetector = detector ? new detector({ formats: ["qr_code"] }) : null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // jsQR caricato lazy solo se serve il fallback.
    let jsQR: ((d: Uint8ClampedArray, w: number, h: number) => { data: string } | null) | null = null;

    async function scanFrame() {
      const video = videoRef.current;
      if (cancelled || lockedRef.current || !video || video.readyState < 2) {
        if (!cancelled) rafRef.current = requestAnimationFrame(() => void scanFrame());
        return;
      }
      try {
        if (nativeDetector) {
          const hits = await nativeDetector.detect(video);
          if (hits[0]?.rawValue) {
            handleHit(hits[0].rawValue);
            return;
          }
        } else if (ctx) {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (w && h) {
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(video, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            if (!jsQR) jsQR = (await import("jsqr")).default;
            const hit = jsQR(img.data, w, h);
            if (hit?.data) {
              handleHit(hit.data);
              return;
            }
          }
        }
      } catch {
        // Frame singolo fallito: ignora e continua col prossimo.
      }
      if (!cancelled) rafRef.current = requestAnimationFrame(() => void scanFrame());
    }

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        rafRef.current = requestAnimationFrame(() => void scanFrame());
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        if (name === "NotAllowedError") {
          setError("Permesso fotocamera negato. Abilitalo nel browser o digita il codice.");
        } else if (name === "NotFoundError") {
          setError("Nessuna fotocamera trovata su questo dispositivo.");
        } else {
          setError("Impossibile avviare la fotocamera. Digita il codice o usa un lettore QR.");
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      stop();
    };
  }, [open, handleHit, stop]);

  return (
    <>
      <button
        type="button"
        className={styles.btnSecondary}
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        Scansiona QR
      </button>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Scansione QR ingresso"
          style={{
            position: "fixed",
            inset: 0,
            background: "color-mix(in srgb, black 78%, transparent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 70,
            padding: "var(--space-4)",
          }}
          onClick={close}
        >
          <div
            style={{
              background: "var(--bg)",
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
              padding: "var(--space-4)",
              width: "min(440px, 100%)",
              textAlign: "center",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className={styles.cardTitle} style={{ marginTop: 0, marginBottom: "var(--space-3)" }}>
              Inquadra il QR del cliente
            </h3>
            {error ? (
              <p role="alert" style={{ color: "#f87171", marginBottom: "var(--space-3)" }}>
                {error}
              </p>
            ) : (
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: "1 / 1",
                  background: "#000",
                  borderRadius: "var(--r-s)",
                  overflow: "hidden",
                  marginBottom: "var(--space-3)",
                }}
              >
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
                {/* Mirino: aiuta a centrare il QR */}
                <div
                  aria-hidden
                  style={{
                    position: "absolute",
                    inset: "18%",
                    border: "2px solid color-mix(in srgb, var(--accent) 80%, white)",
                    borderRadius: 12,
                    boxShadow: "0 0 0 100vmax color-mix(in srgb, black 35%, transparent)",
                  }}
                />
              </div>
            )}
            <button type="button" className={styles.btnSecondary} onClick={close}>
              Chiudi
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
