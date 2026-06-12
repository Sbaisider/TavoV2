"use client";

import { useRouter } from "next/navigation";
import styles from "../../club.module.css";
import type { EventAnalytics, EventComparisonRow } from "@/services/event-analytics.service";

/**
 * Analytics serata v1 (F7): KPI + top prodotti + breakdown zone, tutto
 * server-computed e passato come props. Il client gestisce solo il cambio
 * serata via query param (?serata=).
 */

export type AnalyticsEventOption = {
  id: string;
  name: string;
  dateLabel: string;
  status: string;
};

function formatEuro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

const ORDER_STATUS_LABELS: Array<{ key: string; label: string }> = [
  { key: "BOZZA", label: "Bozze" },
  { key: "INVIATO", label: "Inviati" },
  { key: "LETTO", label: "Letti" },
  { key: "TERMINATO", label: "Terminati" },
  { key: "ANNULLATO", label: "Annullati" },
];

const cellStyle = { padding: "var(--space-2) var(--space-4)" } as const;
const headStyle = { ...cellStyle, fontWeight: 600 } as const;

function DataTable({
  title,
  emptyText,
  head,
  rows,
}: {
  title: string;
  emptyText: string;
  head: Array<{ label: string; align?: "right" }>;
  rows: Array<Array<{ value: string; align?: "right"; muted?: boolean }>>;
}) {
  return (
    <section style={{ marginTop: "var(--space-6)" }}>
      <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className={styles.pageDesc}>{emptyText}</p>
      ) : (
        <div style={{ border: "1px solid var(--line)", borderRadius: "var(--r-m)", overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                {head.map((h) => (
                  <th key={h.label} style={{ ...headStyle, textAlign: h.align ?? "left" }}>
                    {h.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, i) => (
                <tr key={i} style={{ borderTop: "1px solid var(--line)" }}>
                  {cells.map((c, j) => (
                    <td
                      key={j}
                      style={{
                        ...cellStyle,
                        textAlign: c.align ?? "left",
                        color: c.muted ? "var(--muted)" : undefined,
                        fontVariantNumeric: c.align === "right" ? "tabular-nums" : undefined,
                      }}
                    >
                      {c.value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Delta % vs serata precedente: chip verde/rosso, "—" se base zero. */
function DeltaChip({ current, previous }: { current: number; previous: number | null }) {
  if (previous === null || previous === 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return null;
  const up = pct > 0;
  return (
    <span
      style={{
        marginLeft: 6,
        fontSize: 11,
        fontWeight: 700,
        color: up ? "#5ee08b" : "#f87171",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {up ? "▲" : "▼"} {Math.abs(pct)}%
    </span>
  );
}

export function AnalyticsClient({
  clubSlug,
  events,
  selectedEventId,
  analytics,
  comparison,
}: {
  clubSlug: string;
  events: AnalyticsEventOption[];
  selectedEventId: string | null;
  analytics: EventAnalytics | null;
  comparison: EventComparisonRow[];
}) {
  const router = useRouter();

  if (events.length === 0) {
    return (
      <p className={styles.pageDesc}>
        Nessuna serata ancora. Le analytics si popolano con serate, prenotazioni e ordini.
      </p>
    );
  }

  const a = analytics;

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          marginBottom: "var(--space-5)",
          flexWrap: "wrap",
        }}
      >
        <label htmlFor="analytics-serata-select" className={styles.pageDesc} style={{ margin: 0 }}>
          Serata
        </label>
        <select
          id="analytics-serata-select"
          value={selectedEventId ?? ""}
          onChange={(e) =>
            router.push(`/app/club/${clubSlug}/analytics?serata=${encodeURIComponent(e.target.value)}`)
          }
          style={{
            background: "var(--bg-elev)",
            color: "var(--text)",
            border: "1px solid var(--line)",
            borderRadius: "var(--r-s)",
            padding: "var(--space-2) var(--space-3)",
            fontSize: 14,
            minWidth: 280,
          }}
        >
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.dateLabel} — {e.name}
              {e.status === "open" ? " · APERTA" : ""}
            </option>
          ))}
        </select>
        {selectedEventId ? (
          <a
            href={`/api/club/${clubSlug}/event-analytics?eventId=${encodeURIComponent(selectedEventId)}&format=csv`}
            className={styles.btnSecondary}
            download
          >
            Esporta CSV
          </a>
        ) : null}
      </div>

      {!a ? (
        <p className={styles.pageDesc}>Seleziona una serata.</p>
      ) : (
        <>
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard}>
              <div className={styles.kpiCardTitle}>Incasso ordini</div>
              <div className={styles.kpiCardValue}>{formatEuro(a.orders.revenueCentsDone)}</div>
              <div className={styles.kpiCardHint}>
                {a.orders.revenueCentsInProgress > 0
                  ? `+ ${formatEuro(a.orders.revenueCentsInProgress)} in lavorazione`
                  : "solo ordini terminati"}
              </div>
            </div>
            <div className={styles.kpiCard}>
              <div className={styles.kpiCardTitle}>Ordini</div>
              <div className={styles.kpiCardValue}>{a.orders.total}</div>
              <div className={styles.kpiCardHint}>
                {a.orders.tableCount} tavolo · {a.orders.walkinCount} walk-in
              </div>
            </div>
            <div className={styles.kpiCard}>
              <div className={styles.kpiCardTitle}>Scontrino medio</div>
              <div className={styles.kpiCardValue}>{formatEuro(a.orders.avgOrderCentsDone)}</div>
              <div className={styles.kpiCardHint}>media sugli ordini terminati</div>
            </div>
            <div className={styles.kpiCard}>
              <div className={styles.kpiCardTitle}>Prenotazioni</div>
              <div className={styles.kpiCardValue}>{a.reservations.active}</div>
              <div className={styles.kpiCardHint}>
                {a.reservations.cancelled > 0
                  ? `${a.reservations.cancelled} cancellate · `
                  : ""}
                {a.reservations.paxActive} pax
              </div>
            </div>
          </div>

          <section style={{ marginTop: "var(--space-6)" }}>
            <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
              Ordini per stato
            </h2>
            <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              {ORDER_STATUS_LABELS.map(({ key, label }) => (
                <div
                  key={key}
                  style={{
                    border: "1px solid var(--line)",
                    borderRadius: "var(--r-m)",
                    padding: "var(--space-3) var(--space-4)",
                    minWidth: 110,
                  }}
                >
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>{label}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                    {a.orders.byStatus[key] ?? 0}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <DataTable
            title="Top prodotti (ordini terminati)"
            emptyText="Nessun prodotto consumato in questa serata."
            head={[
              { label: "Prodotto" },
              { label: "Quantità", align: "right" },
              { label: "Ricavo", align: "right" },
            ]}
            rows={a.topProducts.map((p) => [
              { value: p.name },
              { value: String(p.quantity), align: "right" as const },
              { value: formatEuro(p.revenueCents), align: "right" as const },
            ])}
          />

          <DataTable
            title="Zone (ordini terminati)"
            emptyText="Nessun ordine terminato in questa serata."
            head={[
              { label: "Zona" },
              { label: "Ordini", align: "right" },
              { label: "Ricavo", align: "right" },
            ]}
            rows={a.zones.map((z) => [
              { value: z.zoneName },
              { value: String(z.ordersCount), align: "right" as const },
              { value: formatEuro(z.revenueCents), align: "right" as const },
            ])}
          />
        </>
      )}

      {comparison.length > 0 ? (
        <section style={{ marginTop: "var(--space-7)" }}>
          <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-1)" }}>
            Confronto serate
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            Ultime {comparison.length} serate chiuse, delta rispetto alla serata precedente.
          </p>
          <div style={{ border: "1px solid var(--line)", borderRadius: "var(--r-m)", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                  <th style={{ ...cellStyle, fontWeight: 600 }}>Serata</th>
                  <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Prenotazioni</th>
                  <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Pax</th>
                  <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Ordini</th>
                  <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Incasso</th>
                  <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Scontrino medio</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row, i) => {
                  // Delta vs la serata precedente in ordine cronologico = riga successiva (lista desc).
                  const prev = comparison[i + 1] ?? null;
                  return (
                    <tr
                      key={row.eventId}
                      style={{ borderTop: "1px solid var(--line)", cursor: "pointer" }}
                      onClick={() =>
                        router.push(
                          `/app/club/${clubSlug}/analytics?serata=${encodeURIComponent(row.eventId)}`
                        )
                      }
                    >
                      <td style={cellStyle}>
                        {row.name}
                        <span style={{ color: "var(--muted)", fontSize: 12 }}>
                          {" "}
                          ·{" "}
                          {new Date(row.dateStart).toLocaleDateString("it-IT", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </span>
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {row.reservationsActive}
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {row.paxActive}
                        <DeltaChip current={row.paxActive} previous={prev?.paxActive ?? null} />
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {row.ordersDone}
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {formatEuro(row.revenueCentsDone)}
                        <DeltaChip current={row.revenueCentsDone} previous={prev?.revenueCentsDone ?? null} />
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {formatEuro(row.avgOrderCentsDone)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
