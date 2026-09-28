"use client";

import { useCallback, useMemo, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type {
  ConsumptionRow,
  SlowMoverRow,
  InventoryValueReport,
  ConsumptionPeriod,
} from "@/services/warehouse-reports.service";

type ProductLite = { id: string; name: string; volumeLabel: string | null };

type Props = {
  clubSlug: string;
  initialConsumption: ConsumptionRow[];
  initialSlowMovers: SlowMoverRow[];
  initialInventory: InventoryValueReport;
  products: ProductLite[];
};

function fmtEur(cents: number): string {
  return (cents / 100).toLocaleString("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

export function ReportListClient({
  clubSlug,
  initialConsumption,
  initialSlowMovers,
  initialInventory,
  products,
}: Props) {
  // === CONSUMI ===
  const [cFrom, setCFrom] = useState<string>(daysAgoIso(30));
  const [cTo, setCTo] = useState<string>(todayIso());
  const [cGroupBy, setCGroupBy] = useState<ConsumptionPeriod>("day");
  const [cProductId, setCProductId] = useState<string>("");
  const [consumption, setConsumption] = useState<ConsumptionRow[]>(initialConsumption);
  const [cLoading, setCLoading] = useState(false);

  const consumptionQS = useMemo(() => {
    const sp = new URLSearchParams();
    if (cFrom) sp.set("from", cFrom);
    if (cTo) sp.set("to", cTo);
    if (cGroupBy) sp.set("groupBy", cGroupBy);
    if (cProductId) sp.set("productId", cProductId);
    return sp.toString();
  }, [cFrom, cTo, cGroupBy, cProductId]);

  const reloadConsumption = useCallback(async () => {
    setCLoading(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-reports/consumption?${consumptionQS}`,
        { credentials: "include", cache: "no-store" }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data)) {
        setConsumption(json.data as ConsumptionRow[]);
      }
    } finally {
      setCLoading(false);
    }
  }, [clubSlug, consumptionQS]);

  // KPI totali consumi
  const consumptionTotals = useMemo(() => {
    let totalQty = 0;
    let totalRevenue = 0;
    const distinctProducts = new Set<string>();
    for (const r of consumption) {
      totalQty += r.quantity;
      totalRevenue += r.revenueCentsEstimated;
      distinctProducts.add(r.productId);
    }
    return { totalQty, totalRevenue, distinctProducts: distinctProducts.size };
  }, [consumption]);

  // === SLOW MOVERS ===
  const [smDays, setSmDays] = useState<string>("30");
  const [slowMovers, setSlowMovers] = useState<SlowMoverRow[]>(initialSlowMovers);
  const [smLoading, setSmLoading] = useState(false);

  const reloadSlowMovers = useCallback(async () => {
    setSmLoading(true);
    try {
      const days = Number.parseInt(smDays, 10);
      const sp = new URLSearchParams();
      if (Number.isFinite(days) && days >= 1) sp.set("days", String(days));
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-reports/slow-movers?${sp.toString()}`,
        { credentials: "include", cache: "no-store" }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data)) {
        setSlowMovers(json.data as SlowMoverRow[]);
      }
    } finally {
      setSmLoading(false);
    }
  }, [clubSlug, smDays]);

  // === INVENTORY ===
  const [inventory, setInventory] = useState<InventoryValueReport>(initialInventory);
  const [invLoading, setInvLoading] = useState(false);

  const reloadInventory = useCallback(async () => {
    setInvLoading(true);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-reports/inventory-value`,
        { credentials: "include", cache: "no-store" }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.data) {
        setInventory(json.data as InventoryValueReport);
      }
    } finally {
      setInvLoading(false);
    }
  }, [clubSlug]);

  // === EXPORT CSV (apre la URL in nuova tab; il browser scarica) ===
  function exportConsumption() {
    const sp = new URLSearchParams(consumptionQS);
    sp.set("format", "csv");
    window.open(
      `/api/club/${clubSlug}/warehouse-reports/consumption?${sp.toString()}`,
      "_blank"
    );
  }
  function exportSlowMovers() {
    const days = Number.parseInt(smDays, 10);
    const sp = new URLSearchParams({ format: "csv" });
    if (Number.isFinite(days) && days >= 1) sp.set("days", String(days));
    window.open(
      `/api/club/${clubSlug}/warehouse-reports/slow-movers?${sp.toString()}`,
      "_blank"
    );
  }
  function exportInventory() {
    window.open(
      `/api/club/${clubSlug}/warehouse-reports/inventory-value?format=csv`,
      "_blank"
    );
  }

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      {/* =================================================================
          SEZIONE 1 — CONSUMI PER PERIODO
      ================================================================= */}
      <article className={styles.reportCard ?? ""} style={reportCardStyle}>
        <header style={reportHeaderStyle}>
          <div>
            <h2 style={reportTitleStyle}>Consumi per periodo</h2>
            <p style={reportSubtitleStyle}>
              Pezzi consumati e revenue stimata dagli ordini terminati.
            </p>
          </div>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={exportConsumption}
            disabled={cLoading || consumption.length === 0}
          >
            Esporta CSV
          </button>
        </header>

        {/* KPI top */}
        <div style={kpiRowStyle}>
          <KpiCard label="Pezzi consumati" value={consumptionTotals.totalQty.toString()} />
          <KpiCard
            label="Revenue stimata"
            value={`€ ${fmtEur(consumptionTotals.totalRevenue)}`}
          />
          <KpiCard
            label="Prodotti distinti"
            value={consumptionTotals.distinctProducts.toString()}
          />
        </div>

        {/* Filtri */}
        <div style={filterRowStyle}>
          <label style={filterLabelStyle}>
            <span style={filterLabelTextStyle}>Da</span>
            <input
              type="date"
              className={styles.dateInput}
              value={cFrom}
              onChange={(e) => setCFrom(e.target.value)}
            />
          </label>
          <label style={filterLabelStyle}>
            <span style={filterLabelTextStyle}>A</span>
            <input
              type="date"
              className={styles.dateInput}
              value={cTo}
              onChange={(e) => setCTo(e.target.value)}
            />
          </label>
          <label style={filterLabelStyle}>
            <span style={filterLabelTextStyle}>Raggruppa</span>
            <select
              className={styles.dateInput}
              value={cGroupBy}
              onChange={(e) => setCGroupBy(e.target.value as ConsumptionPeriod)}
            >
              <option value="day">Giorno</option>
              <option value="week">Settimana</option>
              <option value="month">Mese</option>
            </select>
          </label>
          <label style={filterLabelStyle}>
            <span style={filterLabelTextStyle}>Prodotto</span>
            <select
              className={styles.dateInput}
              value={cProductId}
              onChange={(e) => setCProductId(e.target.value)}
              style={{ minWidth: 200 }}
            >
              <option value="">Tutti</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.volumeLabel ? ` · ${p.volumeLabel}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={reloadConsumption}
            disabled={cLoading}
          >
            {cLoading ? "Aggiorno…" : "Aggiorna"}
          </button>
        </div>

        {consumption.length === 0 ? (
          <p style={emptyStyle}>Nessun consumo registrato nel periodo selezionato.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Periodo</th>
                  <th>Prodotto</th>
                  <th className={styles.tdRight}>Pezzi</th>
                  <th className={styles.tdRight}>Revenue stimata</th>
                </tr>
              </thead>
              <tbody>
                {consumption.map((r, i) => (
                  <tr key={`${r.periodKey}-${r.productId}-${i}`}>
                    <td>{r.periodKey}</td>
                    <td>
                      <div className={styles.cellPrimary}>{r.productName}</div>
                      {r.productVolumeLabel ? (
                        <div className={styles.cellMuted}>{r.productVolumeLabel}</div>
                      ) : null}
                    </td>
                    <td className={styles.tdRight}>{r.quantity}</td>
                    <td className={styles.tdRight}>€ {fmtEur(r.revenueCentsEstimated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* =================================================================
          SEZIONE 2 — SLOW MOVERS
      ================================================================= */}
      <article style={reportCardStyle}>
        <header style={reportHeaderStyle}>
          <div>
            <h2 style={reportTitleStyle}>Slow movers</h2>
            <p style={reportSubtitleStyle}>
              Prodotti con stock ma senza vendite da almeno N giorni (include "mai venduti").
            </p>
          </div>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={exportSlowMovers}
            disabled={smLoading || slowMovers.length === 0}
          >
            Esporta CSV
          </button>
        </header>

        <div style={filterRowStyle}>
          <label style={filterLabelStyle}>
            <span style={filterLabelTextStyle}>Giorni senza vendite</span>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              className={styles.dateInput}
              value={smDays}
              onChange={(e) => setSmDays(e.target.value)}
              style={{ width: 100 }}
            />
          </label>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={reloadSlowMovers}
            disabled={smLoading}
          >
            {smLoading ? "Aggiorno…" : "Aggiorna"}
          </button>
        </div>

        {slowMovers.length === 0 ? (
          <p style={emptyStyle}>Nessun prodotto fermo: tutto si muove.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Prodotto</th>
                  <th>Categoria</th>
                  <th className={styles.tdRight}>Stock</th>
                  <th className={styles.tdRight}>Valore</th>
                  <th>Ultima vendita</th>
                  <th className={styles.tdRight}>Giorni fermi</th>
                </tr>
              </thead>
              <tbody>
                {slowMovers.map((r) => (
                  <tr key={r.productId}>
                    <td>
                      <div className={styles.cellPrimary}>{r.productName}</div>
                      {r.productVolumeLabel ? (
                        <div className={styles.cellMuted}>{r.productVolumeLabel}</div>
                      ) : null}
                    </td>
                    <td>{r.productCategory}</td>
                    <td className={styles.tdRight}>{r.stockTotal}</td>
                    <td className={styles.tdRight}>€ {fmtEur(r.stockValueCents)}</td>
                    <td>{r.lastSoldAt ? fmtDateTime(r.lastSoldAt) : <em>Mai venduto</em>}</td>
                    <td className={styles.tdRight}>
                      {r.daysSinceLastSale != null ? r.daysSinceLastSale : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {/* =================================================================
          SEZIONE 3 — VALORE INVENTARIO
      ================================================================= */}
      <article style={reportCardStyle}>
        <header style={reportHeaderStyle}>
          <div>
            <h2 style={reportTitleStyle}>Valore inventario</h2>
            <p style={reportSubtitleStyle}>
              Patrimoniale dello stock fisico a listino corrente, breakdown per zona.
            </p>
          </div>
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={reloadInventory}
              disabled={invLoading}
            >
              {invLoading ? "Aggiorno…" : "Aggiorna"}
            </button>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={exportInventory}
              disabled={invLoading || inventory.byZone.length === 0}
            >
              Esporta CSV
            </button>
          </div>
        </header>

        <div style={kpiRowStyle}>
          <KpiCard label="Valore totale" value={`€ ${fmtEur(inventory.totalValueCents)}`} />
          <KpiCard label="Pezzi totali" value={inventory.totalQuantity.toString()} />
          <KpiCard
            label="Prodotti distinti"
            value={inventory.distinctProducts.toString()}
          />
        </div>

        {inventory.byZone.length === 0 ? (
          <p style={emptyStyle}>Nessuna giacenza in magazzino.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>Zona</th>
                  <th className={styles.tdRight}>Prodotti distinti</th>
                  <th className={styles.tdRight}>Pezzi</th>
                  <th className={styles.tdRight}>Valore</th>
                </tr>
              </thead>
              <tbody>
                {inventory.byZone.map((z) => (
                  <tr key={z.zoneId}>
                    <td>
                      <div className={styles.cellPrimary}>
                        {z.zoneName}
                        {z.zoneIsMain ? (
                          <span className={styles.cellMuted}> (centrale)</span>
                        ) : null}
                      </div>
                    </td>
                    <td className={styles.tdRight}>{z.distinctProducts}</td>
                    <td className={styles.tdRight}>{z.totalQuantity}</td>
                    <td className={styles.tdRight}>€ {fmtEur(z.valueCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}

// ============================================================
// Mini-componenti riutilizzabili inline
// ============================================================

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        flex: "1 1 180px",
        minWidth: 180,
        padding: "var(--space-4) var(--space-5)",
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: 10,
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          color: "var(--muted)",
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 22, fontWeight: 700, color: "var(--text)" }}>{value}</div>
    </div>
  );
}

// ============================================================
// Stili inline locali (per non sporcare club.module.css)
// ============================================================

const reportCardStyle: React.CSSProperties = {
  background: "var(--bg-elev)",
  border: "1px solid var(--line)",
  borderRadius: 12,
  padding: "var(--space-5)",
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-4)",
};

const reportHeaderStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "var(--space-3)",
  flexWrap: "wrap",
};

const reportTitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: "1.1rem",
  fontWeight: 600,
  color: "var(--text)",
};

const reportSubtitleStyle: React.CSSProperties = {
  margin: "4px 0 0",
  fontSize: 13,
  color: "var(--muted)",
};

const kpiRowStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "var(--space-3)",
};

const filterRowStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "var(--space-3)",
  alignItems: "flex-end",
};

const filterLabelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
};

const filterLabelTextStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: "var(--muted)",
};

const emptyStyle: React.CSSProperties = {
  margin: 0,
  padding: "var(--space-6)",
  textAlign: "center",
  color: "var(--muted)",
  fontSize: 13,
  border: "1px dashed var(--line)",
  borderRadius: 8,
};
