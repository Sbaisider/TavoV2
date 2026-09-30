"use client";

/**
 * Ordini fornitori (TS-2.4 punto 4): proposta d'ordine per fornitore dai
 * consumi del periodo scelto, con testo pronto da incollare (WhatsApp/email)
 * e PDF brandizzato. Risponde alla lamentela del pilota «gli ordini non sono
 * presenti anche se ho caricato le bolle»: Tavò propone, la persona decide.
 */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import styles from "@/modules/club/ui/club.module.css";

export type OrderProposalHorizon = "week" | "month" | "bimonth";

export type OrderProposalItemView = {
  productId: string;
  productName: string;
  volumeLabel: string | null;
  packSize: number | null;
  consumedQty: number;
  stockTotalQty: number;
  proposedQty: number;
  lastUnitPriceCents: number | null;
};

export type OrderProposalGroupWithText = {
  supplierName: string | null;
  /** Testo pronto da incollare, già costruito lato server. */
  messageText: string;
  items: OrderProposalItemView[];
};

export type OrderProposalReportWithText = {
  horizon: OrderProposalHorizon;
  windowDays: number;
  windowStart: string;
  windowEnd: string;
  totalProposedQty: number;
  groups: OrderProposalGroupWithText[];
};

type Props = {
  clubSlug: string;
  initialReport: OrderProposalReportWithText | null;
};

/** Envelope standard { ok, data | error } della GET order-proposals. */
type ApiEnvelope =
  | { ok: true; data: OrderProposalReportWithText }
  | { ok: false; error?: { code?: string; message?: string } };

const HORIZON_OPTIONS: Array<{ id: OrderProposalHorizon; label: string }> = [
  { id: "week", label: "Settimana" },
  { id: "month", label: "Mese" },
  { id: "bimonth", label: "Bimestre" },
];

function fmtEuro(cents: number | null): string {
  if (cents === null) return "—";
  return `€ ${(cents / 100).toFixed(2).replace(".", ",")}`;
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("it-IT");
  } catch {
    return iso;
  }
}

/** Chiave stabile del gruppo (supplierName è unico nel report; null = senza fornitore). */
function groupKey(supplierName: string | null): string {
  return supplierName ?? "__senza_fornitore__";
}

export function OrdiniFornitoriClient({ clubSlug, initialReport }: Props) {
  const [report, setReport] = useState<OrderProposalReportWithText | null>(initialReport);
  const [horizon, setHorizon] = useState<OrderProposalHorizon>(
    initialReport?.horizon ?? "week"
  );
  const [pendingHorizon, setPendingHorizon] = useState<OrderProposalHorizon | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Feedback "Copiato ✓" sul gruppo appena copiato, per 2 secondi.
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  // Gruppi in cui la clipboard ha fallito: mostriamo il testo selezionabile.
  const [fallbackKeys, setFallbackKeys] = useState<ReadonlySet<string>>(new Set());
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    []
  );

  const loadHorizon = useCallback(
    async (next: OrderProposalHorizon) => {
      setPendingHorizon(next);
      setError(null);
      try {
        const res = await fetch(`/api/club/${clubSlug}/order-proposals?horizon=${next}`, {
          credentials: "include",
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as ApiEnvelope | null;
        if (res.ok && json?.ok) {
          setReport(json.data);
          setHorizon(next);
        } else {
          const message =
            json && !json.ok && json.error?.message
              ? json.error.message
              : "Impossibile aggiornare la proposta. Riprova.";
          setError(message);
        }
      } catch {
        setError("Impossibile aggiornare la proposta. Controlla la connessione e riprova.");
      } finally {
        setPendingHorizon(null);
      }
    },
    [clubSlug]
  );

  const copyMessage = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      // La copia è riuscita: se per questo gruppo era aperto il fallback, lo chiudiamo.
      setFallbackKeys((prev) => {
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard non disponibile (permessi negati, contesto non sicuro):
      // mostriamo il testo in un'area selezionabile da copiare a mano.
      setCopiedKey(null);
      setFallbackKeys((prev) => new Set(prev).add(key));
    }
  }, []);

  const loading = pendingHorizon !== null;
  const hasGroups = report !== null && report.groups.length > 0;

  return (
    <section style={rootStyle}>
      <p className={styles.pageDesc}>
        Tavò legge i consumi (ordini serata e conte d&apos;inventario), li confronta con
        quello che hai in casa e prepara l&apos;ordine per ogni fornitore. Tu controlli,
        aggiusti e invii.
      </p>

      <div style={toolbarStyle}>
        <div style={horizonGroupStyle} role="group" aria-label="Orizzonte della proposta">
          {HORIZON_OPTIONS.map((opt) => {
            const active = opt.id === horizon;
            return (
              <button
                key={opt.id}
                type="button"
                className={active ? styles.btnPrimary : styles.btnSecondary}
                aria-pressed={active}
                disabled={loading}
                onClick={() => {
                  if (!active) void loadHorizon(opt.id);
                }}
              >
                {pendingHorizon === opt.id ? `${opt.label}…` : opt.label}
              </button>
            );
          })}
        </div>
        {hasGroups ? (
          <a
            className={styles.btnSecondary}
            href={`/api/club/${clubSlug}/order-proposals?horizon=${horizon}&format=pdf`}
          >
            Scarica PDF
          </a>
        ) : null}
      </div>

      {report ? (
        <p style={periodStyle}>
          Periodo: dal {fmtDate(report.windowStart)} al {fmtDate(report.windowEnd)} (
          {report.windowDays} giorni) · pezzi proposti in totale: {report.totalProposedQty}
        </p>
      ) : null}

      {error ? <p className={styles.modalError}>{error}</p> : null}

      {!hasGroups ? (
        <div className={styles.emptyState}>
          <p>
            Nessun consumo registrato nel periodo. I consumi nascono dagli ordini della
            serata e dalle conte d&apos;inventario: fai il primo inventario e torna qui.
          </p>
          <Link
            className={styles.btnSecondary}
            href={`/app/club/${clubSlug}/magazzino/inventario`}
          >
            Vai all&apos;inventario
          </Link>
        </div>
      ) : (
        report?.groups.map((group) => {
          const key = groupKey(group.supplierName);
          const title = group.supplierName ?? "Senza fornitore";
          return (
            <section key={key} style={cardStyle} aria-label={`Ordine per ${title}`}>
              <header style={cardHeaderStyle}>
                <div>
                  <h2 style={cardTitleStyle}>{title}</h2>
                  {group.supplierName === null ? (
                    <p className={styles.cellMuted} style={cardSubtitleStyle}>
                      fornitore non indicato nelle bolle di questi prodotti
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={() => void copyMessage(key, group.messageText)}
                >
                  {copiedKey === key ? "Copiato ✓" : "Copia messaggio"}
                </button>
              </header>

              {fallbackKeys.has(key) ? (
                <textarea
                  readOnly
                  value={group.messageText}
                  rows={Math.min(12, group.messageText.split("\n").length + 1)}
                  style={fallbackTextareaStyle}
                  aria-label={`Testo dell'ordine per ${title}`}
                  onFocus={(e) => e.currentTarget.select()}
                />
              ) : null}

              <div className={styles.tableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Prodotto</th>
                      <th className={styles.tdRight}>Da ordinare</th>
                      <th className={styles.tdRight}>Consumo periodo</th>
                      <th className={styles.tdRight}>In casa</th>
                      <th className={styles.tdRight}>Ultimo prezzo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((item) => (
                      <tr key={item.productId}>
                        <td>
                          <div className={styles.cellPrimary}>{item.productName}</div>
                          {item.volumeLabel ? (
                            <div className={styles.cellMuted}>{item.volumeLabel}</div>
                          ) : null}
                        </td>
                        <td className={styles.tdRight}>
                          {item.proposedQty > 0 ? (
                            <>
                              <strong>{item.proposedQty}</strong>
                              {item.packSize !== null && item.packSize > 1 ? (
                                <div className={styles.cellMuted}>
                                  {Math.round(item.proposedQty / item.packSize)} cartoni da{" "}
                                  {item.packSize}
                                </div>
                              ) : null}
                            </>
                          ) : (
                            <>
                              —
                              <div className={styles.cellMuted}>coperto dalla giacenza</div>
                            </>
                          )}
                        </td>
                        <td className={styles.tdRight}>{item.consumedQty}</td>
                        <td className={styles.tdRight}>{item.stockTotalQty}</td>
                        <td className={styles.tdRight}>{fmtEuro(item.lastUnitPriceCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}
    </section>
  );
}

// ============================================================
// Stili inline locali (per non aggiungere classi a club.module.css),
// stesso pattern di ReportListClient.
// ============================================================

const rootStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-5)",
};

const toolbarStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "var(--space-3)",
  flexWrap: "wrap",
};

const horizonGroupStyle: CSSProperties = {
  display: "flex",
  gap: "var(--space-2)",
  flexWrap: "wrap",
};

const periodStyle: CSSProperties = {
  margin: 0,
  fontSize: 13,
  color: "var(--muted)",
};

const cardStyle: CSSProperties = {
  background: "var(--bg-elev)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  padding: "var(--space-5)",
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-4)",
};

const cardHeaderStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "var(--space-3)",
  flexWrap: "wrap",
};

const cardTitleStyle: CSSProperties = {
  margin: 0,
  fontSize: "1.1rem",
  fontWeight: 600,
  color: "var(--text)",
};

const cardSubtitleStyle: CSSProperties = {
  margin: "2px 0 0",
};

const fallbackTextareaStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "var(--space-3)",
  background: "var(--surface)",
  color: "var(--text)",
  border: "1px solid var(--line)",
  borderRadius: 8,
  fontSize: 13,
  lineHeight: 1.45,
  fontFamily: "inherit",
  resize: "vertical",
};
