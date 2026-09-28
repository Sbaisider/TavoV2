"use client";

import { useCallback, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { StockAlertRow } from "@/repos/warehouse-stock.repo";
import { StockTransferModal } from "@/components/warehouse/StockTransferModal";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialAlerts: StockAlertRow[];
};

/**
 * Pagina Alert (Step 18) — lista delle righe di stock sotto soglia, ordinate
 * per gravità decrescente. Read-only per la lettura; "Vai alla zona" porta al
 * dettaglio zona dove l'operatore può rettificare o smistare.
 *
 * UX:
 *  - Empty state esplicito ("Nessun alert attivo")
 *  - Bottone refresh manuale (gli alert sono derivati dallo stock, quindi
 *    refreshare riprende l'ultima foto)
 *  - Severity badge colorato: arancione 1-49%, rosso 50-99%, nero 100% (esaurito)
 */

function severityClass(pct: number): { color: string; bg: string; border: string; label: string } {
  if (pct >= 100) {
    // Esaurito o oltre
    return {
      color: "#ffffff",
      bg: "#7f1d1d",
      border: "#991b1b",
      label: "Esaurito",
    };
  }
  if (pct >= 50) {
    return {
      color: "#fecaca",
      bg: "color-mix(in srgb, #f87171 18%, transparent)",
      border: "color-mix(in srgb, #f87171 50%, var(--line))",
      label: "Critico",
    };
  }
  return {
    color: "#fed7aa",
    bg: "color-mix(in srgb, #fb923c 18%, transparent)",
    border: "color-mix(in srgb, #fb923c 50%, var(--line))",
    label: "Sotto soglia",
  };
}

export function AlertListClient({ clubSlug, canEdit, initialAlerts }: Props) {
  const [alerts, setAlerts] = useState<StockAlertRow[]>(initialAlerts);
  const [loading, setLoading] = useState(false);

  // Bottone "Rifornisci" su una riga in alert → apre StockTransferModal in modalità
  // "inbound": destinazione e prodotto sono fissati, l'utente sceglie solo da quale
  // zona prendere e quanti pezzi.
  const [refillTarget, setRefillTarget] = useState<StockAlertRow | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/warehouse-stock/alerts`, {
        credentials: "include",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data)) {
        setAlerts(json.data as StockAlertRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, [clubSlug]);

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
              {alerts.length === 0
                ? "Tutto sopra soglia."
                : `${alerts.length} prodott${alerts.length === 1 ? "o" : "i"} sotto soglia.`}
            </p>
          </div>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={refresh}
            disabled={loading}
          >
            {loading ? "Aggiorno…" : "Aggiorna"}
          </button>
        </div>
      </header>

      {alerts.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            Nessun alert attivo. Imposta soglie minime sulle righe stock
            (azione "Default" sulla zona) per ricevere segnalazioni qui.
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Stato</th>
                <th>Prodotto</th>
                <th>Zona</th>
                <th className={styles.tdRight}>Disponibile</th>
                <th className={styles.tdRight}>Soglia</th>
                <th className={styles.tdRight}>Sotto soglia</th>
                <th aria-label="Azioni" />
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => {
                const sev = severityClass(a.severityPct);
                return (
                  <tr key={`${a.zoneId}-${a.productId}`}>
                    <td>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          padding: "2px 10px",
                          fontSize: 11,
                          fontWeight: 600,
                          letterSpacing: "0.04em",
                          textTransform: "uppercase",
                          color: sev.color,
                          background: sev.bg,
                          border: `1px solid ${sev.border}`,
                          borderRadius: 999,
                        }}
                      >
                        {sev.label}
                      </span>
                    </td>
                    <td>
                      <div className={styles.cellPrimary}>{a.productName}</div>
                      {a.productVolumeLabel ? (
                        <div className={styles.cellMuted}>{a.productVolumeLabel}</div>
                      ) : null}
                    </td>
                    <td>
                      {a.zoneName}
                      {a.zoneIsMain ? (
                        <span className={styles.cellMuted}> (centrale)</span>
                      ) : null}
                    </td>
                    <td className={styles.tdRight}>
                      <strong>{a.available}</strong>
                      {a.qtyReserved > 0 ? (
                        <div className={styles.cellMuted}>+{a.qtyReserved} impegnati</div>
                      ) : null}
                    </td>
                    <td className={styles.tdRight}>{a.lowThreshold}</td>
                    <td className={styles.tdRight}>{a.severityPct}%</td>
                    <td className={styles.tdActions}>
                      {canEdit ? (
                        <button
                          type="button"
                          className={styles.btnPrimary}
                          onClick={() => setRefillTarget(a)}
                          title="Trasferisci pezzi da un'altra zona o dal magazzino centrale per ricaricare questa scorta"
                        >
                          Rifornisci
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modale Rifornisci (Step 18): trasferimento INBOUND verso questa riga in alert.
          TO + prodotto bloccati dal prefill, l'utente sceglie FROM + quantità. */}
      {refillTarget ? (
        <StockTransferModal
          open
          clubSlug={clubSlug}
          prefill={{
            kind: "inbound",
            toZoneId: refillTarget.zoneId,
            productId: refillTarget.productId,
            productName: refillTarget.productName,
            productVolumeLabel: refillTarget.productVolumeLabel,
          }}
          onClose={() => setRefillTarget(null)}
             onSuccess={() => { void refresh(); }}
        />
      ) : null}
    </section>
  );
}
