"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./StockTransferModal.module.css";

/**
 * Modale "Rettifica stock" — Step 17. Permette all'operatore di registrare
 * una rettifica manuale dello stock per una coppia (zona, prodotto), con motivo
 * obbligatorio da lista chiusa e nota opzionale.
 *
 * Casi d'uso reali:
 *   - Rottura: 2 bottiglie cadute → delta = -2, reason = ROTTURA
 *   - Inventario: conto e scopro 5 in più → delta = +5, reason = INVENTARIO
 *   - Omaggio: bottiglia data al proprietario → delta = -1, reason = OMAGGIO
 *   - Errore carico precedente → delta = ±N, reason = ERRORE_CARICO
 *
 * Stile e comportamento allineati a StockTransferModal:
 *   - Portal su document.body, backdrop blur, click-out NON chiude (dati editati).
 *   - Bottoni outline soft amber (no gradient pieni, no glow).
 *   - ESC chiude se non sta submittando.
 *
 * Riusa il CSS module di StockTransferModal per evitare duplicazione di stile.
 */

const REASONS = [
  { value: "ROTTURA", label: "Rottura" },
  { value: "INVENTARIO", label: "Inventario (conteggio fisico)" },
  { value: "OMAGGIO", label: "Omaggio / consumo staff" },
  { value: "ERRORE_CARICO", label: "Errore carico precedente" },
  { value: "ALTRO", label: "Altro" },
] as const;

export type StockAdjustModalProps = {
  open: boolean;
  clubSlug: string;
  /** Prefill dalla riga di stock corrente nella zona. */
  prefill: {
    zoneId: string;
    productId: string;
    productName: string;
    productVolumeLabel: string | null;
    currentQuantity: number;
    qtyReserved: number;
  };
  onClose: () => void;
  onSuccess?: (args: { delta: number; newQuantity: number }) => void;
};

export function StockAdjustModal({
  open,
  clubSlug,
  prefill,
  onClose,
  onSuccess,
}: StockAdjustModalProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [delta, setDelta] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset all'apertura
  useEffect(() => {
    if (!open) return;
    setDelta("");
    setReason("");
    setNote("");
    setSubmitting(false);
    setError(null);
  }, [open]);

  // ESC chiude
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, submitting, onClose]);

  const available = prefill.currentQuantity - prefill.qtyReserved;
  const deltaParsed = Number.parseInt(delta, 10);
  const deltaValid =
    Number.isFinite(deltaParsed) &&
    Number.isInteger(deltaParsed) &&
    deltaParsed !== 0 &&
    Math.abs(deltaParsed) <= 1_000_000;

  // Per delta negativo: |delta| ≤ available
  const exceedsAvailable = deltaValid && deltaParsed < 0 && Math.abs(deltaParsed) > available;

  const canSubmit =
    !submitting && deltaValid && !exceedsAvailable && reason.length > 0;

  const previewNewQty = deltaValid ? prefill.currentQuantity + deltaParsed : null;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSubmit) return;
      setError(null);
      setSubmitting(true);

      try {
        const res = await fetch(`/api/club/${clubSlug}/warehouse-stock/adjust`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            zoneId: prefill.zoneId,
            productId: prefill.productId,
            delta: deltaParsed,
            reason,
            note: note.trim() || null,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          const baseMsg =
            typeof json?.error?.message === "string"
              ? json.error.message
              : "Errore durante la rettifica";
          const avail = json?.error?.details?.available;
          const msg =
            typeof avail === "number"
              ? `${baseMsg} (disponibili: ${avail})`
              : baseMsg;
          setError(msg);
          return;
        }
        const newQty =
          json.data && typeof json.data.newQuantity === "number"
            ? json.data.newQuantity
            : prefill.currentQuantity + deltaParsed;
        onSuccess?.({ delta: deltaParsed, newQuantity: newQty });
        onClose();
      } catch {
        setError("Errore di rete: riprova");
      } finally {
        setSubmitting(false);
      }
    },
    [canSubmit, clubSlug, prefill, deltaParsed, reason, note, onSuccess, onClose]
  );

  if (!open || !mounted) return null;

  return createPortal(
    <div className={styles.backdrop} role="presentation">
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Rettifica stock"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.head}>
          <h2 className={styles.title}>Rettifica stock</h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={submitting}
            aria-label="Chiudi"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "contents" }}>
          <div className={styles.body}>
            {/* Prodotto + situazione attuale */}
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Prodotto</span>
              <input
                type="text"
                className={styles.input}
                value={`${prefill.productName}${prefill.productVolumeLabel ? ` · ${prefill.productVolumeLabel}` : ""}`}
                disabled
                readOnly
              />
              <p className={styles.hint}>
                Attualmente in zona:{" "}
                <span className={styles.hintEmphasis}>
                  {prefill.currentQuantity} pezzi
                </span>
                {prefill.qtyReserved > 0
                  ? ` (di cui ${prefill.qtyReserved} impegnati in ordini)`
                  : ""}
              </p>
            </label>

            {/* Delta */}
            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                Variazione (intero, può essere negativo)
              </span>
              <input
                type="text"
                inputMode="numeric"
                pattern="-?[0-9]*"
                className={styles.input}
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                placeholder="Es. -2 (ho rotto 2) oppure +5 (avevo perso 5)"
                disabled={submitting}
                required
              />
              {previewNewQty != null ? (
                <p
                  className={`${styles.hint} ${exceedsAvailable ? styles.hintWarning : ""}`}
                >
                  Nuova quantità in zona:{" "}
                  <span className={styles.hintEmphasis}>{previewNewQty} pezzi</span>
                  {exceedsAvailable
                    ? ` — eccede il disponibile (${available}), riduci il delta o annulla prima gli ordini impegnati`
                    : ""}
                </p>
              ) : null}
            </label>

            {/* Motivo */}
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Motivo</span>
              <select
                className={styles.select}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={submitting}
                required
              >
                <option value="">— Seleziona motivo —</option>
                {REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Nota opzionale */}
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Nota (opzionale)</span>
              <textarea
                className={styles.input}
                style={{ height: 80, paddingTop: 8, paddingBottom: 8 }}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                placeholder="Dettagli del caso, riferimento bolla, ecc."
                disabled={submitting}
              />
            </label>

            {error ? <p className={styles.error}>{error}</p> : null}
          </div>

          <div className={styles.foot}>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={onClose}
              disabled={submitting}
            >
              Annulla
            </button>
            <button
              type="submit"
              className={styles.btnPrimary}
              disabled={!canSubmit}
            >
              {submitting ? "Salvataggio…" : "Salva rettifica"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
