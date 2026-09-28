"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import type {
  EventAnalytics,
  EventComparisonRow,
  EventConsumptionStats,
  EventLiveSnapshot,
  EventOrdersStats,
  EventTablePerformance,
  PrPerformanceRow,
} from "@/services/event-analytics.service";
import type { ReconcilableOrder } from "@/services/event-orders.service";
import type { SavedView } from "@/services/analytics-saved-views.service";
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

const DAY_MS = 86_400_000;
/** Data YYYY-MM-DD in fuso Europe/Rome dato un timestamp ms. */
function romeYmd(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Europe/Rome" });
}
/** Preset rapidi di intervallo (H.8): ultimi 7/30 gg, questo mese, questo trimestre. */
function quickRanges(): Array<{ label: string; from: string; to: string }> {
  const now = Date.now();
  const today = romeYmd(now);
  const [y, m] = today.split("-");
  const monthNum = parseInt(m, 10);
  const quarterStartMonth = Math.floor((monthNum - 1) / 3) * 3 + 1;
  return [
    { label: "Ultimi 7 giorni", from: romeYmd(now - 6 * DAY_MS), to: today },
    { label: "Ultimi 30 giorni", from: romeYmd(now - 29 * DAY_MS), to: today },
    { label: "Questo mese", from: `${y}-${m}-01`, to: today },
    { label: "Questo trimestre", from: `${y}-${String(quarterStartMonth).padStart(2, "0")}-01`, to: today },
  ];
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

/**
 * Grafico a barre orizzontali leggero: SVG/CSS inline tematizzato con le variabili
 * della palette (accent amber su warm-dark), nessuna dipendenza esterna. Barre
 * proporzionali al valore massimo della serie; label a sinistra, valore a destra.
 */
function BarChart({
  title,
  items,
  emptyText = "Nessun dato.",
  marginTop = "var(--space-6)",
}: {
  title: string;
  items: Array<{ label: string; value: number; valueLabel: string }>;
  emptyText?: string;
  marginTop?: string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <section style={{ marginTop }}>
      <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-3)" }}>
        {title}
      </h2>
      {items.length === 0 ? (
        <p className={styles.pageDesc}>{emptyText}</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          {items.map((it, i) => {
            const pct = it.value > 0 ? Math.max(3, Math.round((it.value / max) * 100)) : 0;
            return (
              <div
                key={i}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(72px, 120px) 1fr auto",
                  alignItems: "center",
                  gap: "var(--space-3)",
                }}
              >
                <span
                  title={it.label}
                  style={{
                    fontSize: 12,
                    color: "var(--muted)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {it.label}
                </span>
                <span
                  aria-hidden
                  style={{
                    position: "relative",
                    height: 18,
                    background: "var(--bg-elev)",
                    borderRadius: 999,
                    overflow: "hidden",
                  }}
                >
                  <span
                    style={{
                      position: "absolute",
                      insetBlock: 0,
                      insetInlineStart: 0,
                      width: `${pct}%`,
                      background: "var(--accent)",
                      opacity: 0.85,
                      borderRadius: 999,
                    }}
                  />
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 72,
                    textAlign: "right",
                  }}
                >
                  {it.valueLabel}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Core KPI + ordini per stato + top prodotti + zone (riusato da serata e intervallo). */
function AnalyticsCore({
  a,
  onIncassoClick,
  reconcilableCount = 0,
}: {
  a: EventAnalytics;
  onIncassoClick?: () => void;
  reconcilableCount?: number;
}) {
  const incassoClickable = Boolean(onIncassoClick) && reconcilableCount > 0;
  return (
    <>
      <div className={styles.kpiGrid}>
        {incassoClickable ? (
          <button
            type="button"
            onClick={onIncassoClick}
            className={styles.kpiCard}
            style={{
              textAlign: "left",
              font: "inherit",
              color: "inherit",
              width: "100%",
              cursor: "pointer",
              border: "1px solid var(--accent)",
              background: "color-mix(in srgb, var(--accent) 8%, transparent)",
            }}
            title="Ci sono ordini rimasti in lavorazione: clicca per terminarli o annullarli"
          >
            <div className={styles.kpiCardTitle}>Incasso</div>
            <div className={styles.kpiCardValue}>{formatEuro(a.orders.revenueCentsDone)}</div>
            <div className={styles.kpiCardHint} style={{ color: "var(--accent)", fontWeight: 600 }}>
              + {formatEuro(a.orders.revenueCentsInProgress)} in lavorazione · {reconcilableCount}{" "}
              {reconcilableCount === 1 ? "ordine da sistemare" : "ordini da sistemare"} →
            </div>
          </button>
        ) : (
          <div className={styles.kpiCard}>
            <div className={styles.kpiCardTitle}>Incasso</div>
            <div className={styles.kpiCardValue}>{formatEuro(a.orders.revenueCentsDone)}</div>
            <div className={styles.kpiCardHint}>
              {a.orders.revenueCentsInProgress > 0
                ? `+ ${formatEuro(a.orders.revenueCentsInProgress)} in lavorazione`
                : "tavoli pagati + ordini terminati"}
            </div>
          </div>
        )}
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

      <BarChart
        title="Top prodotti (ordini terminati)"
        emptyText="Nessun prodotto consumato."
        items={a.topProducts.slice(0, 10).map((p) => ({
          label: p.name,
          value: p.quantity,
          valueLabel: `${p.quantity} · ${formatEuro(p.revenueCents)}`,
        }))}
      />

      <DataTable
        title="Dettaglio prodotti"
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
      <BarChart
        title="Volumi per ora"
        emptyText="Nessun ordine."
        marginTop="var(--space-2)"
        items={stats.byHour.map((b) => ({
          label: `${b.hour}:00`,
          value: b.orders,
          valueLabel: `${b.orders}${b.ordersDone ? ` · ${b.ordersDone} ok` : ""}`,
        }))}
      />

      <DataTable
        title="Dettaglio per ora"
        emptyText="Nessun ordine."
        head={[
          { label: "Ora" },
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

/**
 * Modale di riconciliazione: elenca gli ordini rimasti "in lavorazione" su una
 * serata chiusa e per ciascuno permette di Terminare (servito → scarico stock,
 * entra nell'incasso) o Annullare (non servito → rilascia la riserva). Chiama
 * POST /event-orders/[orderId]/reconcile e ricarica i dati SSR.
 */
function ReconcileModal({
  clubSlug,
  orders,
  onClose,
}: {
  clubSlug: string;
  orders: ReconcilableOrder[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function act(orderId: string, action: "terminate" | "cancel", reasonText?: string) {
    setBusyId(orderId);
    setError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/event-orders/${orderId}/reconcile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "cancel" ? { action, reason: reasonText } : { action }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setError(json?.error?.message ?? "Operazione non riuscita.");
        setBusyId(null);
        return;
      }
      setCancelFor(null);
      setReason("");
      setBusyId(null);
      router.refresh();
      // Se era l'ultimo ordine da sistemare, chiudo il modale.
      if (orders.length <= 1) onClose();
    } catch {
      setError("Errore di rete.");
      setBusyId(null);
    }
  }

  const btnBase = {
    font: "inherit",
    padding: "var(--space-1) var(--space-3)",
    borderRadius: "var(--r-s)",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600,
  } as const;

  return (
    <div
      role="dialog"
      aria-modal
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: "var(--space-4)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-l)",
          padding: "var(--space-5)",
          width: "min(560px, 100%)",
          maxHeight: "85vh",
          overflowY: "auto",
        }}
      >
        <h2 className={styles.cardTitle} style={{ fontSize: "1.1rem", marginBottom: "var(--space-2)" }}>
          Ordini da sistemare
        </h2>
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-4)" }}>
          La serata è chiusa. Per ogni ordine rimasto in lavorazione scegli: <strong>Termina</strong> se
          è stato servito (scala il magazzino ed entra nell&apos;incasso), <strong>Annulla</strong> se
          non è stato servito (libera i prodotti riservati).
        </p>

        {error ? (
          <p style={{ color: "#f87171", fontSize: 13, marginBottom: "var(--space-3)" }}>{error}</p>
        ) : null}

        {orders.length === 0 ? (
          <p className={styles.pageDesc}>Nessun ordine da sistemare.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            {orders.map((o) => (
              <div
                key={o.id}
                style={{
                  border: "1px solid var(--line)",
                  borderRadius: "var(--r-m)",
                  padding: "var(--space-3)",
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {formatEuro(o.totalCents)} · {o.zoneName ?? "Zona —"}{" "}
                  <span style={{ color: "var(--muted)", fontWeight: 400, fontSize: 12 }}>({o.status})</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: "var(--space-2)" }}>
                  {o.itemsSummary || "Nessuna riga"}
                </div>

                {cancelFor === o.id ? (
                  <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      autoFocus
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Motivo annullamento (obbligatorio)"
                      maxLength={500}
                      style={{
                        flex: "1 1 200px",
                        background: "var(--bg-elev)",
                        color: "var(--text)",
                        border: "1px solid var(--line)",
                        borderRadius: "var(--r-s)",
                        padding: "var(--space-1) var(--space-2)",
                        fontSize: 13,
                      }}
                    />
                    <button
                      type="button"
                      disabled={busyId === o.id || reason.trim().length === 0}
                      onClick={() => act(o.id, "cancel", reason)}
                      style={{
                        ...btnBase,
                        color: "#f87171",
                        border: "1px solid #f87171",
                        background: "color-mix(in srgb, #f87171 8%, transparent)",
                        opacity: busyId === o.id || reason.trim().length === 0 ? 0.5 : 1,
                      }}
                    >
                      Conferma annullamento
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCancelFor(null);
                        setReason("");
                      }}
                      style={{ ...btnBase, color: "var(--muted)", border: "1px solid var(--line)", background: "transparent" }}
                    >
                      Indietro
                    </button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: "var(--space-2)" }}>
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => act(o.id, "terminate")}
                      style={{
                        ...btnBase,
                        color: "var(--accent)",
                        border: "1px solid var(--accent)",
                        background: "color-mix(in srgb, var(--accent) 10%, transparent)",
                        opacity: busyId === o.id ? 0.5 : 1,
                      }}
                    >
                      {busyId === o.id ? "…" : "Termina"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => {
                        setCancelFor(o.id);
                        setReason("");
                        setError(null);
                      }}
                      style={{ ...btnBase, color: "var(--muted)", border: "1px solid var(--line)", background: "transparent" }}
                    >
                      Annulla
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: "var(--space-4)", textAlign: "right" }}>
          <button
            type="button"
            onClick={onClose}
            style={{ ...btnBase, color: "var(--text)", border: "1px solid var(--line)", background: "transparent" }}
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Barra "Viste salvate" (H.8): chip cliccabili che riapplicano una serata o un
 * intervallo salvato; "+ Salva vista" salva la selezione corrente. Per-utente.
 */
function SavedViewsBar({
  clubSlug,
  views,
  currentSerataId,
  currentFrom,
  currentTo,
  isRange,
}: {
  clubSlug: string;
  views: SavedView[];
  currentSerataId: string | null;
  currentFrom: string;
  currentTo: string;
  isRange: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyView(v: SavedView) {
    if (v.serataId) {
      router.push(`/app/club/${clubSlug}/analytics?serata=${encodeURIComponent(v.serataId)}`);
    } else if (v.rangeFrom && v.rangeTo) {
      router.push(`/app/club/${clubSlug}/analytics?from=${v.rangeFrom}&to=${v.rangeTo}`);
    }
  }

  async function save() {
    if (name.trim().length === 0) return;
    setBusy(true);
    setError(null);
    const payload = isRange
      ? { name, from: currentFrom, to: currentTo }
      : { name, serataId: currentSerataId };
    try {
      const res = await fetch(`/api/club/${clubSlug}/analytics/saved-views`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setError(json?.error?.message ?? "Salvataggio non riuscito.");
        setBusy(false);
        return;
      }
      setName("");
      setSaving(false);
      setBusy(false);
      router.refresh();
    } catch {
      setError("Errore di rete.");
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/analytics/saved-views/${id}`, { method: "DELETE" });
      const json = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !json.ok) {
        setError(json?.error?.message ?? "Eliminazione non riuscita.");
        setBusy(false);
        return;
      }
      setBusy(false);
      router.refresh();
    } catch {
      setError("Errore di rete.");
      setBusy(false);
    }
  }

  const canSave = isRange ? Boolean(currentFrom && currentTo) : Boolean(currentSerataId);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "var(--space-2)",
        flexWrap: "wrap",
        marginBottom: "var(--space-5)",
      }}
    >
      <span className={styles.pageDesc} style={{ margin: 0 }}>
        Viste salvate
      </span>
      {views.length === 0 ? (
        <span className={styles.pageDesc} style={{ margin: 0, opacity: 0.7 }}>
          nessuna
        </span>
      ) : (
        views.map((v) => (
          <span
            key={v.id}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              border: "1px solid var(--line)",
              borderRadius: 999,
              padding: "2px 8px 2px 10px",
              fontSize: 12,
            }}
          >
            <button
              type="button"
              onClick={() => applyView(v)}
              style={{ font: "inherit", color: "var(--text)", background: "none", border: "none", cursor: "pointer", padding: 0 }}
            >
              {v.name}
            </button>
            <button
              type="button"
              aria-label="Elimina vista"
              disabled={busy}
              onClick={() => remove(v.id)}
              style={{ font: "inherit", color: "var(--muted)", background: "none", border: "none", cursor: "pointer", padding: 0, lineHeight: 1 }}
            >
              ×
            </button>
          </span>
        ))
      )}
      {saving ? (
        <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome vista"
            maxLength={80}
            style={{ background: "var(--bg-elev)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: "var(--r-s)", padding: "var(--space-1) var(--space-2)", fontSize: 12 }}
          />
          <button
            type="button"
            className={styles.btnSecondary}
            style={{ fontSize: 12 }}
            disabled={busy || name.trim().length === 0}
            onClick={save}
          >
            Salva
          </button>
          <button
            type="button"
            onClick={() => {
              setSaving(false);
              setName("");
            }}
            className={styles.pageDesc}
            style={{ margin: 0, background: "none", border: "none", cursor: "pointer" }}
          >
            annulla
          </button>
        </span>
      ) : (
        <button
          type="button"
          className={styles.btnSecondary}
          style={{ fontSize: 12 }}
          disabled={!canSave}
          onClick={() => {
            setSaving(true);
            setError(null);
          }}
          title={canSave ? "Salva la vista corrente" : "Seleziona una serata o un intervallo"}
        >
          + Salva vista
        </button>
      )}
      {error ? <span style={{ color: "#f87171", fontSize: 12 }}>{error}</span> : null}
    </div>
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
  reconcilableOrders,
  savedViews,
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
  reconcilableOrders: ReconcilableOrder[];
  savedViews: SavedView[];
  range: RangeResult | null;
  rangeFrom: string;
  rangeTo: string;
}) {
  const router = useRouter();
  const [reconcileOpen, setReconcileOpen] = useState(false);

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
          <>
            <a
              href={`/api/club/${clubSlug}/event-analytics?eventId=${encodeURIComponent(selectedEventId)}&format=csv`}
              className={styles.btnSecondary}
              download
            >
              Esporta CSV
            </a>
            <a
              href={`/api/club/${clubSlug}/event-analytics?eventId=${encodeURIComponent(selectedEventId)}&format=pdf`}
              className={styles.btnSecondary}
              download
            >
              Esporta PDF
            </a>
          </>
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
        <span className={styles.pageDesc} style={{ margin: 0, opacity: 0.6 }}>|</span>
        {quickRanges().map((r) => (
          <button
            key={r.label}
            type="button"
            onClick={() => router.push(`/app/club/${clubSlug}/analytics?from=${r.from}&to=${r.to}`)}
            className={styles.btnSecondary}
            style={{ fontSize: 12 }}
          >
            {r.label}
          </button>
        ))}
        {range ? (
          <a href={`/app/club/${clubSlug}/analytics${selectedEventId ? `?serata=${encodeURIComponent(selectedEventId)}` : ""}`} className={styles.pageDesc} style={{ margin: 0 }}>
            ✕ azzera
          </a>
        ) : null}
      </form>

      <SavedViewsBar
        clubSlug={clubSlug}
        views={savedViews}
        currentSerataId={selectedEventId}
        currentFrom={rangeFrom}
        currentTo={rangeTo}
        isRange={Boolean(range)}
      />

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

          <AnalyticsCore
            a={a}
            onIncassoClick={reconcilableOrders.length > 0 ? () => setReconcileOpen(true) : undefined}
            reconcilableCount={reconcilableOrders.length}
          />

          {reconcileOpen ? (
            <ReconcileModal
              clubSlug={clubSlug}
              orders={reconcilableOrders}
              onClose={() => setReconcileOpen(false)}
            />
          ) : null}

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
          <BarChart
            title="Incasso per serata"
            marginTop="var(--space-3)"
            items={[...comparison].reverse().map((row) => ({
              label: new Date(row.dateStart).toLocaleDateString("it-IT", {
                day: "2-digit",
                month: "short",
              }),
              value: row.revenueCentsDone,
              valueLabel: formatEuro(row.revenueCentsDone),
            }))}
          />
          <div
            style={{
              border: "1px solid var(--line)",
              borderRadius: "var(--r-m)",
              overflow: "hidden",
              marginTop: "var(--space-4)",
            }}
          >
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
