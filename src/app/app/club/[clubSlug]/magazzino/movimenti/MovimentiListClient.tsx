"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { MovementListRow } from "@/repos/stock-movements.repo";
import type { StockMovementType } from "@/db/schema";

type ZoneLite = { id: string; name: string; isMainWarehouse: boolean };
type ProductLite = { id: string; name: string; volumeLabel: string | null };

type Props = {
  clubSlug: string;
  initialMovements: MovementListRow[];
  zones: ZoneLite[];
  products: ProductLite[];
};

const TYPE_LABELS: Record<StockMovementType, string> = {
  LOAD: "Carico",
  TRANSFER: "Trasferimento",
  ORDER_CONSUMED: "Consumo ordine",
  ADJUSTMENT: "Rettifica",
};

const REASON_LABELS: Record<string, string> = {
  ROTTURA: "Rottura",
  INVENTARIO: "Inventario",
  OMAGGIO: "Omaggio",
  ERRORE_CARICO: "Errore carico",
  ALTRO: "Altro",
};

/** Italianizza ISO datetime per visualizzazione tabella. */
function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/**
 * Rendering compatto della direzione del movimento.
 *   LOAD            → "→ Magazzino centrale"
 *   ORDER_CONSUMED  → "Bar 1 →"
 *   TRANSFER        → "Bar 1 → Bar 2"
 *   ADJUSTMENT +N   → "+ Bar 1"
 *   ADJUSTMENT -N   → "- Bar 1"
 */
function MovementDirection({ m }: { m: MovementListRow }) {
  const fromName = m.fromZoneName
    ? `${m.fromZoneName}${m.fromZoneIsMain ? " (centrale)" : ""}`
    : null;
  const toName = m.toZoneName
    ? `${m.toZoneName}${m.toZoneIsMain ? " (centrale)" : ""}`
    : null;

  if (m.type === "ADJUSTMENT") {
    const isPositive = m.toZoneId != null; // toZoneId NOT NULL = entrata
    const zoneName = isPositive ? toName : fromName;
    return (
      <span>
        <span style={{ color: isPositive ? "#5ee08b" : "#f87171", fontWeight: 600 }}>
          {isPositive ? "+" : "−"}
        </span>{" "}
        {zoneName}
      </span>
    );
  }
  if (m.type === "LOAD") {
    return <span>→ {toName}</span>;
  }
  if (m.type === "ORDER_CONSUMED") {
    return <span>{fromName} →</span>;
  }
  return (
    <span>
      {fromName} → {toName}
    </span>
  );
}

export function MovimentiListClient({
  clubSlug,
  initialMovements,
  zones,
  products,
}: Props) {
  const [movements, setMovements] = useState<MovementListRow[]>(initialMovements);
  const [loading, setLoading] = useState(false);

  // Filtri (state controllato)
  const [productFilter, setProductFilter] = useState<string>("");
  const [zoneFilter, setZoneFilter] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<StockMovementType | "">("");
  const [dateFromFilter, setDateFromFilter] = useState<string>("");
  const [dateToFilter, setDateToFilter] = useState<string>("");

  const hasActiveFilter = Boolean(
    productFilter || zoneFilter || typeFilter || dateFromFilter || dateToFilter
  );

  const fetchWithFilters = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (productFilter) params.set("productId", productFilter);
    if (zoneFilter) params.set("zoneId", zoneFilter);
    if (typeFilter) params.set("type", typeFilter);
    if (dateFromFilter) params.set("dateFrom", dateFromFilter);
    if (dateToFilter) params.set("dateTo", dateToFilter);

    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-movements?${params.toString()}`,
        { credentials: "include", cache: "no-store" }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data)) {
        setMovements(json.data as MovementListRow[]);
      }
    } finally {
      setLoading(false);
    }
  }, [clubSlug, productFilter, zoneFilter, typeFilter, dateFromFilter, dateToFilter]);

  // Debounce: refetch 250ms dopo l'ultimo cambio filtro per evitare flood al cambio
  // veloce di tre dropdown in fila.
  useEffect(() => {
    const t = setTimeout(() => {
      void fetchWithFilters();
    }, 250);
    return () => clearTimeout(t);
  }, [fetchWithFilters]);

  const productOptions = useMemo(() => {
    return [...products].sort((a, b) => a.name.localeCompare(b.name, "it"));
  }, [products]);

  const zoneOptions = useMemo(() => {
    // Centrale per primo, poi alfabetico
    return [...zones].sort((a, b) => {
      if (a.isMainWarehouse && !b.isMainWarehouse) return -1;
      if (!a.isMainWarehouse && b.isMainWarehouse) return 1;
      return a.name.localeCompare(b.name, "it");
    });
  }, [zones]);

  function resetFilters() {
    setProductFilter("");
    setZoneFilter("");
    setTypeFilter("");
    setDateFromFilter("");
    setDateToFilter("");
  }

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions} style={{ flexWrap: "wrap" }}>
          <select
            className={styles.dateInput}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as StockMovementType | "")}
            aria-label="Filtra per tipo"
            style={{ minWidth: 160 }}
          >
            <option value="">Tutti i tipi</option>
            <option value="LOAD">Carichi</option>
            <option value="TRANSFER">Trasferimenti</option>
            <option value="ORDER_CONSUMED">Consumi ordini</option>
            <option value="ADJUSTMENT">Rettifiche</option>
          </select>
          <select
            className={styles.dateInput}
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            aria-label="Filtra per prodotto"
            style={{ minWidth: 200 }}
          >
            <option value="">Tutti i prodotti</option>
            {productOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.volumeLabel ? ` · ${p.volumeLabel}` : ""}
              </option>
            ))}
          </select>
          <select
            className={styles.dateInput}
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            aria-label="Filtra per zona"
            style={{ minWidth: 180 }}
          >
            <option value="">Tutte le zone</option>
            {zoneOptions.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
                {z.isMainWarehouse ? " (centrale)" : ""}
              </option>
            ))}
          </select>
          <input
            type="date"
            className={styles.dateInput}
            value={dateFromFilter}
            onChange={(e) => setDateFromFilter(e.target.value)}
            aria-label="Data inizio"
            title="Data inizio (inclusivo)"
          />
          <input
            type="date"
            className={styles.dateInput}
            value={dateToFilter}
            onChange={(e) => setDateToFilter(e.target.value)}
            aria-label="Data fine"
            title="Data fine (inclusivo)"
          />
          {hasActiveFilter ? (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={resetFilters}
            >
              Reset
            </button>
          ) : null}
        </div>
      </header>

      {loading ? (
        <div className={styles.emptyState}>
          <p>Caricamento movimenti…</p>
        </div>
      ) : movements.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            {hasActiveFilter
              ? "Nessun movimento corrisponde ai filtri."
              : "Nessun movimento registrato."}
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Tipo</th>
                <th>Prodotto</th>
                <th className={styles.tdRight}>Qt.</th>
                <th>Direzione</th>
                <th>Motivo / Note</th>
                <th>Operatore</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td>{formatDateTime(m.createdAt)}</td>
                  <td>{TYPE_LABELS[m.type]}</td>
                  <td>
                    <div className={styles.cellPrimary}>{m.productName}</div>
                    {m.productVolumeLabel ? (
                      <div className={styles.cellMuted}>{m.productVolumeLabel}</div>
                    ) : null}
                  </td>
                  <td className={styles.tdRight}>{m.quantity}</td>
                  <td>
                    <MovementDirection m={m} />
                  </td>
                  <td>
                    {m.reason ? (
                      <span className={styles.cellPrimary}>
                        {REASON_LABELS[m.reason] ?? m.reason}
                      </span>
                    ) : null}
                    {m.note ? (
                      <div
                        className={styles.cellMuted}
                        style={{ maxWidth: 280 }}
                        title={m.note}
                      >
                        {m.note}
                      </div>
                    ) : null}
                    {!m.reason && !m.note ? <span>—</span> : null}
                  </td>
                  <td>{m.actorDisplayName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
