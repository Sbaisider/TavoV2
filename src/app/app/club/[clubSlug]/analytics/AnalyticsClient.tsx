"use client";

import { useRouter } from "next/navigation";
import styles from "../../club.module.css";
import type {
  EventAnalytics,
  EventComparisonRow,
  EventConsumptionStats,
  EventLiveSnapshot,
  EventOrdersStats,
  EventTablePerformance,
  PrPerformanceRow,
} from "@/services/event-analytics.service";
import { AnalyticsLiveBridge } from "./AnalyticsLiveBridge";

/**
 * Analytics serata (F7 v1 + viste avanzate H): KPI + top prodotti + zone, più
 * dashboard LIVE (serata aperta), performance PR, performance tavoli, statistiche
 * ordini, consumi magazzino e intervallo date custom. Tutto server-computed e
 * passato come props; il client gestisce selettore, form intervallo e bridge SSE.
 */

export type AnalyticsEventOption = {
  id: string;
  name: string;
  dateLabel: string;
  status: string;
};

type RangeResult = { from: string; to: string; eventCount: number; analytics: EventAnalytics };

function formatEuro(cents: number): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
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

function MiniCard({ title, value, hint }: { title: string; value: string; hint?: string }) {
  return (
    <div
      style={{
        border: "1px solid var(--line)",
        borderRadius: "var(--r-m)",
        padding: "var(--space-3) var(--space-4)",
        minWidth: 130,
      }}
    >
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{title}</div>
      <div style={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {hint ? <div style={{ fontSize: 11, color: "var(--muted)" }}>{hint}</div> : null}
    </div>
  );
}

/** Core KPI + ordini per stato + top prodotti + zone (riusato da serata e intervallo). */
function AnalyticsCore({ a }: { a: EventAnalytics }) {
  return (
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
            {a.reservations.cancelled > 0 ? `${a.reservations.cancelled} cancellate · ` : ""}
            {a.reservations.noShow > 0 ? `${a.reservations.noShow} no-show · ` : ""}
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
            <MiniCard key={key} title={label} value={String(a.orders.byStatus[key] ?? 0)} />
          ))}
        </div>
      </section>

      <DataTable
        title="Top prodotti (ordini terminati)"
        emptyText="Nessun prodotto consumato."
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
        emptyText="Nessun ordine terminato."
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
  );
}

/** AN1 — dashboard LIVE della serata aperta (KPI + bridge SSE per il refresh). */
function LiveDashboard({
  clubSlug,
  eventId,
  live,
}: {
  clubSlug: string;
  eventId: string;
  live: EventLiveSnapshot;
}) {
  return (
    <section style={{ marginBottom: "var(--space-6)" }}>
      <AnalyticsLiveBridge clubSlug={clubSlug} eventId={eventId} />
      <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-1)" }}>
        <span style={{ color: "#5ee08b" }}>●</span> Live
      </h2>
      <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
        Aggiornamento automatico in tempo reale durante la serata.
      </p>
      <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <MiniCard
          title="Tavoli occupati"
          value={`${live.tables.active}/${live.tables.total}`}
          hint={`${live.tables.reserved} prenotati · ${live.tables.free} liberi`}
        />
        <MiniCard title="Persone sedute" value={String(live.peopleSeated)} />
        <MiniCard title="Paganti" value={String(live.payers)} />
        <MiniCard
          title="Ingressi"
          value={String(live.entrances.pax)}
          hint={`${live.entrances.entries} check-in`}
        />
        <MiniCard
          title="Ordini aperti"
          value={String(live.orders.open)}
          hint={`${live.orders.done} terminati`}
        />
        <MiniCard
          title="Incasso live"
          value={formatEuro(live.orders.revenueCentsDone)}
          hint={
            live.orders.revenueCentsInProgress > 0
              ? `+ ${formatEuro(live.orders.revenueCentsInProgress)} in corso`
              : undefined
          }
        />
      </div>
    </section>
  );
}

/** AN4 — statistiche operative ordini. */
function OrdersStatsSection({ stats }: { stats: EventOrdersStats }) {
  return (
    <section style={{ marginTop: "var(--space-6)" }}>
      <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
        Statistiche ordini
      </h2>
      <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginBottom: "var(--space-4)" }}>
        <MiniCard title="Tempo medio evasione" value={formatDuration(stats.avgFulfillmentSeconds)} hint="bozza → terminato" />
        <MiniCard title="Cancellazioni" value={`${stats.cancellationPct}%`} hint={`${stats.cancelled} su ${stats.total}`} />
        <MiniCard title="Terminati" value={String(stats.done)} />
      </div>
      <DataTable
        title="Volumi per ora"
        emptyText="Nessun ordine."
        head={[
          { label: "Ora (UTC)" },
          { label: "Ordini", align: "right" },
          { label: "Terminati", align: "right" },
          { label: "Incasso", align: "right" },
        ]}
        rows={stats.byHour.map((b) => [
          { value: `${b.hour}:00` },
          { value: String(b.orders), align: "right" as const },
          { value: String(b.ordersDone), align: "right" as const },
          { value: formatEuro(b.revenueCentsDone), align: "right" as const },
        ])}
      />
    </section>
  );
}

export function AnalyticsClient({
  clubSlug,
  events,
  selectedEventId,
  analytics,
  live,
  prPerformance,
  tablePerformance,
  ordersStats,
  consumption,
  comparison,
  range,
  rangeFrom,
  rangeTo,
}: {
  clubSlug: string;
  events: AnalyticsEventOption[];
  selectedEventId: string | null;
  analytics: EventAnalytics | null;
  live: EventLiveSnapshot | null;
  prPerformance: PrPerformanceRow[];
  tablePerformance: EventTablePerformance | null;
  ordersStats: EventOrdersStats | null;
  consumption: EventConsumptionStats | null;
  comparison: EventComparisonRow[];
  range: RangeResult | null;
  rangeFrom: string;
  rangeTo: string;
}) {
  const router = useRouter();

  if (events.length === 0) {
    return (
      <p className={styles.pageDesc}>
        Nessuna serata ancora. Le analytics si popolano con serate, prenotazioni e ordini.
      </p>
    );
  }

  const goToSerata = (eventId: string) =>
    router.push(`/app/club/${clubSlug}/analytics?serata=${encodeURIComponent(eventId)}`);

  const a = analytics;

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          marginBottom: "var(--space-4)",
          flexWrap: "wrap",
        }}
      >
        <label htmlFor="analytics-serata-select" className={styles.pageDesc} style={{ margin: 0 }}>
          Serata
        </label>
        <select
          id="analytics-serata-select"
          value={selectedEventId ?? ""}
          onChange={(e) => goToSerata(e.target.value)}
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

      {/* AN6 — Intervallo date custom. GET form: navigazione via query param. */}
      <form
        method="get"
        action={`/app/club/${clubSlug}/analytics`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-2)",
          marginBottom: "var(--space-5)",
          flexWrap: "wrap",
        }}
      >
        <label className={styles.pageDesc} style={{ margin: 0 }}>
          Intervallo
        </label>
        <input
          type="date"
          name="from"
          defaultValue={rangeFrom}
          style={{ background: "var(--bg-elev)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: "var(--r-s)", padding: "var(--space-1) var(--space-2)", fontSize: 14 }}
        />
        <span className={styles.pageDesc} style={{ margin: 0 }}>→</span>
        <input
          type="date"
          name="to"
          defaultValue={rangeTo}
          style={{ background: "var(--bg-elev)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: "var(--r-s)", padding: "var(--space-1) var(--space-2)", fontSize: 14 }}
        />
        <button type="submit" className={styles.btnSecondary}>
          Applica
        </button>
        {range ? (
          <a href={`/app/club/${clubSlug}/analytics${selectedEventId ? `?serata=${encodeURIComponent(selectedEventId)}` : ""}`} className={styles.pageDesc} style={{ margin: 0 }}>
            ✕ azzera
          </a>
        ) : null}
      </form>

      {range ? (
        <section>
          <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-1)" }}>
            Intervallo {range.from.slice(0, 10)} → {range.to.slice(0, 10)}
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            {range.eventCount} serate nel periodo. Ricavi sempre da ordini terminati.
          </p>
          <AnalyticsCore a={range.analytics} />
        </section>
      ) : !a ? (
        <p className={styles.pageDesc}>Seleziona una serata.</p>
      ) : (
        <>
          {live && selectedEventId ? (
            <LiveDashboard clubSlug={clubSlug} eventId={selectedEventId} live={live} />
          ) : null}

          <AnalyticsCore a={a} />

          <DataTable
            title="Performance PR"
            emptyText="Nessun PR con lista o prenotazioni in questa serata."
            head={[
              { label: "PR" },
              { label: "Invitati", align: "right" },
              { label: "Presenti", align: "right" },
              { label: "Conv.", align: "right" },
              { label: "Prenot. (pax)", align: "right" },
              { label: "Fatturato", align: "right" },
            ]}
            rows={prPerformance.map((p) => [
              { value: p.prName },
              { value: `${p.invitedEntries} (${p.invitedPax})`, align: "right" as const },
              { value: `${p.presentEntries} (${p.presentPax})`, align: "right" as const },
              { value: p.conversionPct === null ? "—" : `${p.conversionPct}%`, align: "right" as const },
              { value: `${p.reservations} (${p.reservationPax})`, align: "right" as const },
              { value: formatEuro(p.revenueCentsDone), align: "right" as const },
            ])}
          />

          {tablePerformance ? (
            <>
              <section style={{ marginTop: "var(--space-6)" }}>
                <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
                  Performance tavoli
                </h2>
                <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                  <MiniCard
                    title="Occupazione"
                    value={`${tablePerformance.occupancyPct}%`}
                    hint={`${tablePerformance.reservedTables}/${tablePerformance.totalTables} tavoli`}
                  />
                  <MiniCard title="Slot vuoti" value={String(tablePerformance.emptyTables.length)} />
                </div>
              </section>
              <DataTable
                title="Tavoli per ricavo"
                emptyText="Nessun tavolo per questa serata."
                head={[
                  { label: "Tavolo" },
                  { label: "Prenot.", align: "right" },
                  { label: "Pax", align: "right" },
                  { label: "Ordini", align: "right" },
                  { label: "Ricavo", align: "right" },
                ]}
                rows={tablePerformance.tables.map((t) => [
                  { value: t.name ? `${t.code} · ${t.name}` : t.code },
                  { value: String(t.reservationsActive), align: "right" as const },
                  { value: String(t.paxActive), align: "right" as const },
                  { value: String(t.ordersDone), align: "right" as const },
                  { value: formatEuro(t.revenueCentsDone), align: "right" as const },
                ])}
              />
            </>
          ) : null}

          {ordersStats ? <OrdersStatsSection stats={ordersStats} /> : null}

          {consumption ? (
            <>
              <DataTable
                title="Consumi per prodotto"
                emptyText="Nessun consumo registrato (ordini terminati)."
                head={[{ label: "Prodotto" }, { label: "Pezzi", align: "right" }]}
                rows={consumption.byProduct.map((p) => [
                  { value: p.name },
                  { value: String(p.quantity), align: "right" as const },
                ])}
              />
              <DataTable
                title="Consumi per zona"
                emptyText="Nessun consumo registrato (ordini terminati)."
                head={[
                  { label: "Zona" },
                  { label: "Pezzi", align: "right" },
                  { label: "Prodotti", align: "right" },
                ]}
                rows={consumption.byZone.map((z) => [
                  { value: z.zoneName },
                  { value: String(z.quantity), align: "right" as const },
                  { value: String(z.distinctProducts), align: "right" as const },
                ])}
              />
            </>
          ) : null}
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
                      onClick={() => goToSerata(row.eventId)}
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
