"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";

type ZoneLite = { id: string; name: string; isMainWarehouse: boolean };

type Props = {
  clubSlug: string;
  canEdit: boolean;
  zones: ZoneLite[];
};

/** Riga del foglio di conta come la restituisce GET inventory-count. */
type CountSheetRow = {
  productId: string;
  productName: string;
  volumeLabel: string | null;
  category: string | null;
  packSize: number | null;
  imageUrl: string | null;
  expectedQty: number;
  reservedQty: number;
};

type CountSheet = {
  zoneName: string;
  isMainWarehouse: boolean;
  rows: CountSheetRow[];
};

type AppliedAdjustment = { productId: string; delta: number; movementId: string };

type ApplyResult = { applied: AppliedAdjustment[]; unchanged: number; zoneId: string };

type ConflictRow = { productId: string; countedQty: number; reserved: number };

type GeneratedListSummary = {
  zoneName: string;
  created: boolean;
  itemCount?: number;
  skippedReason?: "NO_DELTA" | "CAMBUSA" | "NO_STANDARDS";
};

/** Envelope standard { ok, data | error, requestId } di src/lib/api-response.ts. */
type ApiErrorPayload = {
  code?: string;
  message?: string;
  details?: { conflicts?: ConflictRow[] };
};

type ApiEnvelope<T> = {
  ok?: boolean;
  data?: T;
  error?: ApiErrorPayload;
};

type Step = "zone" | "count" | "review" | "done";

/**
 * Inventario conta rapida (TS-2.4): scegli la zona, conta gli scaffali,
 * conferma le differenze. Input vuoto = riga non contata (non inviata);
 * Enter / frecce spostano il focus tra le righe per il flusso da PC.
 */
export function InventarioClient({ clubSlug, canEdit, zones }: Props) {
  const [step, setStep] = useState<Step>("zone");
  const [selectedZone, setSelectedZone] = useState<ZoneLite | null>(null);
  const [sheet, setSheet] = useState<CountSheet | null>(null);
  const [loadingZoneId, setLoadingZoneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Conta: valore grezzo per prodotto (solo cifre; "" = non contato).
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");

  // Riepilogo e submit.
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [conflicts, setConflicts] = useState<ConflictRow[] | null>(null);
  const idempotencyKeyRef = useRef<string>("");

  // Esito finale + generazione distinte.
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [pickGenerating, setPickGenerating] = useState(false);
  const [pickResult, setPickResult] = useState<GeneratedListSummary[] | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const pickIdempotencyKeyRef = useRef<string>("");

  // Refs per il focus avanti/indietro tra gli input delle righe.
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const rows = useMemo(() => sheet?.rows ?? [], [sheet]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.productName.toLowerCase().includes(q) ||
        (r.category ?? "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  /** Righe con input compilato: sono le uniche che verranno inviate. */
  const countedRows = useMemo(
    () =>
      rows
        .filter((r) => (counts[r.productId] ?? "") !== "")
        .map((r) => ({ row: r, counted: parseInt(counts[r.productId], 10) })),
    [rows, counts]
  );

  const diffRows = useMemo(
    () => countedRows.filter((c) => c.counted - c.row.expectedQty !== 0),
    [countedRows]
  );
  const sameRows = countedRows.length - diffRows.length;

  function resetAll() {
    setStep("zone");
    setSelectedZone(null);
    setSheet(null);
    setError(null);
    setCounts({});
    setSearch("");
    setNote("");
    setConflicts(null);
    setApplyResult(null);
    setPickResult(null);
    setPickError(null);
    inputRefs.current.clear();
  }

  async function openZone(zone: ZoneLite) {
    setLoadingZoneId(zone.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-stock/inventory-count?zoneId=${zone.id}`,
        { credentials: "include", cache: "no-store" }
      );
      const json = (await res.json().catch(() => null)) as ApiEnvelope<CountSheet> | null;
      if (!res.ok || !json?.ok || !json.data) {
        setError(json?.error?.message ?? "Errore nel caricamento del foglio di conta");
        return;
      }
      setSelectedZone(zone);
      setSheet(json.data);
      setCounts({});
      setSearch("");
      setStep("count");
    } catch {
      setError("Errore di rete: riprova");
    } finally {
      setLoadingZoneId(null);
    }
  }

  function setCountValue(productId: string, raw: string) {
    // Solo cifre: tutto il resto viene scartato. "" = riga non contata.
    const digits = raw.replace(/\D/g, "");
    setCounts((prev) => ({ ...prev, [productId]: digits }));
  }

  function moveFocus(currentProductId: string, direction: 1 | -1) {
    const idx = visibleRows.findIndex((r) => r.productId === currentProductId);
    if (idx === -1) return;
    const next = visibleRows[idx + direction];
    if (!next) return;
    const el = inputRefs.current.get(next.productId);
    if (el) {
      el.focus();
      el.select();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>, productId: string) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      moveFocus(productId, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveFocus(productId, -1);
    }
  }

  function goToReview() {
    // Chiave generata UNA volta all'ingresso nel riepilogo: il retry del
    // submit riusa la stessa chiave e il server non riapplica la conta.
    idempotencyKeyRef.current = crypto.randomUUID();
    setConflicts(null);
    setError(null);
    setStep("review");
  }

  async function submitCount() {
    if (!selectedZone || countedRows.length === 0) return;
    setSubmitting(true);
    setError(null);
    setConflicts(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/warehouse-stock/inventory-count`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        credentials: "include",
        body: JSON.stringify({
          zoneId: selectedZone.id,
          counts: countedRows.map((c) => ({
            productId: c.row.productId,
            countedQty: c.counted,
          })),
          note: note.trim() !== "" ? note.trim() : null,
        }),
      });
      const json = (await res.json().catch(() => null)) as ApiEnvelope<ApplyResult> | null;
      if (!res.ok || !json?.ok || !json.data) {
        if (json?.error?.code === "RESERVED_CONFLICT" && json.error.details?.conflicts) {
          setConflicts(json.error.details.conflicts);
        }
        setError(json?.error?.message ?? "Errore durante la conferma dell'inventario");
        return;
      }
      // Chiave nuova per la generazione distinte di questa conta.
      pickIdempotencyKeyRef.current = crypto.randomUUID();
      setPickResult(null);
      setPickError(null);
      setApplyResult(json.data);
      setStep("done");
    } catch {
      setError("Errore di rete: riprova");
    } finally {
      setSubmitting(false);
    }
  }

  async function generatePickLists() {
    setPickGenerating(true);
    setPickError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/pick-lists`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": pickIdempotencyKeyRef.current,
        },
        credentials: "include",
        body: JSON.stringify({ origin: "inventory" }),
      });
      const json = (await res.json().catch(() => null)) as ApiEnvelope<{
        generated: GeneratedListSummary[];
      }> | null;
      if (!res.ok || !json?.ok || !json.data) {
        setPickError(json?.error?.message ?? "Errore nella generazione delle distinte");
        return;
      }
      setPickResult(json.data.generated);
    } catch {
      setPickError("Errore di rete: riprova");
    } finally {
      setPickGenerating(false);
    }
  }

  const productNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) map.set(r.productId, r.productName);
    return map;
  }, [rows]);

  function zoneLabel(zone: ZoneLite): string {
    return zone.isMainWarehouse ? "Magazzino centrale (cambusa/deposito)" : zone.name;
  }

  function rowTitle(row: CountSheetRow): string {
    return row.volumeLabel ? `${row.productName} ${row.volumeLabel}` : row.productName;
  }

  function pickSummaryLine(g: GeneratedListSummary): string {
    if (g.created) return `${g.zoneName}: distinta con ${g.itemCount ?? 0} prodotti`;
    if (g.skippedReason === "NO_DELTA") return `${g.zoneName}: già a standard`;
    if (g.skippedReason === "CAMBUSA") return `${g.zoneName}: esclusa (zona sorgente)`;
    return `${g.zoneName}: nessuno standard impostato`;
  }

  // --- Solo lettura: la conta richiede owner/admin/manager. ---
  if (!canEdit) {
    return (
      <div className={styles.emptyState}>
        <p>Solo owner, admin o manager possono fare l&apos;inventario.</p>
      </div>
    );
  }

  // --- STEP 1: scelta zona. ---
  if (step === "zone") {
    return (
      <section>
        <h2 className={styles.pageTitle}>Che zona conti?</h2>
        <p className={styles.pageDesc}>
          Scegli la zona, conta gli scaffali, conferma le differenze. Fine.
        </p>
        {error ? <p className={styles.modalError}>{error}</p> : null}
        <div className={styles.touchList}>
          {zones.map((zone) => (
            <button
              key={zone.id}
              type="button"
              className={styles.touchBtn}
              disabled={loadingZoneId !== null}
              onClick={() => void openZone(zone)}
            >
              {loadingZoneId === zone.id ? "Caricamento…" : zoneLabel(zone)}
            </button>
          ))}
        </div>
      </section>
    );
  }

  // --- STEP 2: conta della zona. ---
  if (step === "count" && sheet) {
    return (
      <section>
        <div className={styles.touchSticky}>
          <input
            type="text"
            className={styles.touchSearchInput}
            placeholder={`Cerca in ${sheet.zoneName}…`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cerca prodotto per nome o categoria"
          />
          <span className={styles.touchRowMeta}>
            {countedRows.length}/{rows.length} contati
          </span>
        </div>

        {rows.length === 0 ? (
          <div className={styles.emptyState}>
            <p>Nessun prodotto in questa zona: non c&apos;è niente da contare.</p>
          </div>
        ) : (
          <div className={styles.touchList}>
            {visibleRows.map((row) => (
              <div key={row.productId} className={styles.touchRow}>
                <div className={styles.touchRowMain}>
                  <span className={styles.touchRowTitle}>{rowTitle(row)}</span>
                  <span className={styles.touchRowMeta}>
                    {[row.category, `in lista: ${row.expectedQty}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <input
                  ref={(el) => {
                    if (el) inputRefs.current.set(row.productId, el);
                    else inputRefs.current.delete(row.productId);
                  }}
                  className={styles.touchQtyInput}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="—"
                  value={counts[row.productId] ?? ""}
                  onChange={(e) => setCountValue(row.productId, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(e, row.productId)}
                  aria-label={`Quantità contata per ${rowTitle(row)}`}
                />
              </div>
            ))}
          </div>
        )}

        <div className={styles.touchStickyBottom}>
          <button
            type="button"
            className={`${styles.touchBtn} ${styles.touchBtnPrimary}`}
            disabled={countedRows.length === 0}
            onClick={goToReview}
          >
            Rivedi differenze ({diffRows.length})
          </button>
          <button type="button" className={styles.touchBtn} onClick={resetAll}>
            Annulla
          </button>
        </div>
      </section>
    );
  }

  // --- STEP 3: riepilogo differenze e conferma. ---
  if (step === "review" && sheet) {
    return (
      <section>
        <h2 className={styles.pageTitle}>Riepilogo — {sheet.zoneName}</h2>

        {diffRows.length === 0 ? (
          <p className={styles.pageDesc}>Nessuna differenza rispetto alla lista.</p>
        ) : (
          <div className={styles.touchList}>
            {diffRows.map(({ row, counted }) => {
              const delta = counted - row.expectedQty;
              return (
                <div key={row.productId} className={styles.touchRow}>
                  <div className={styles.touchRowMain}>
                    <span className={styles.touchRowTitle}>{rowTitle(row)}</span>
                    <span className={styles.touchRowMeta}>
                      {row.expectedQty} → {counted}
                    </span>
                  </div>
                  <span className={delta > 0 ? styles.diffPositive : styles.diffNegative}>
                    {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {sameRows > 0 ? (
          <p className={styles.pageDesc}>
            {sameRows} {sameRows === 1 ? "prodotto confermato" : "prodotti confermati"} senza
            differenze
          </p>
        ) : null}

        <p>
          <input
            type="text"
            className={styles.modalFieldInput}
            placeholder="Nota (opzionale)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Nota inventario"
          />
        </p>

        {error ? <p className={styles.modalError}>{error}</p> : null}
        {conflicts && conflicts.length > 0 ? (
          <div className={styles.touchList}>
            {conflicts.map((c) => (
              <p key={c.productId} className={styles.modalError}>
                {productNameById.get(c.productId) ?? c.productId}: contati {c.countedQty},
                impegnati {c.reserved}
              </p>
            ))}
          </div>
        ) : null}

        <div className={styles.touchStickyBottom}>
          <button
            type="button"
            className={`${styles.touchBtn} ${styles.touchBtnPrimary}`}
            disabled={submitting}
            onClick={() => void submitCount()}
          >
            {submitting ? "Conferma in corso…" : "Conferma inventario"}
          </button>
          <button
            type="button"
            className={styles.touchBtn}
            disabled={submitting}
            onClick={() => {
              setError(null);
              setConflicts(null);
              setStep("count");
            }}
          >
            Torna alla conta
          </button>
        </div>
      </section>
    );
  }

  // --- STEP finale: esito. ---
  if (step === "done" && applyResult) {
    return (
      <section>
        <h2 className={styles.pageTitle}>Inventario registrato ✓</h2>
        <p className={styles.pageDesc}>
          {applyResult.applied.length}{" "}
          {applyResult.applied.length === 1 ? "rettifica applicata" : "rettifiche applicate"},{" "}
          {applyResult.unchanged} {applyResult.unchanged === 1 ? "invariato" : "invariati"}.
        </p>

        <div className={styles.touchList}>
          <Link
            href={`/app/club/${clubSlug}/magazzino/movimenti`}
            className={styles.btnSecondary}
          >
            Vedi movimenti
          </Link>
          <button type="button" className={styles.touchBtn} onClick={resetAll}>
            Conta un&apos;altra zona
          </button>
          {canEdit && pickResult === null ? (
            <button
              type="button"
              className={styles.touchBtn}
              disabled={pickGenerating}
              onClick={() => void generatePickLists()}
            >
              {pickGenerating ? "Generazione in corso…" : "Genera distinte di prelievo"}
            </button>
          ) : null}
        </div>

        {pickError ? <p className={styles.modalError}>{pickError}</p> : null}
        {pickResult ? (
          <>
            <div className={styles.touchList}>
              {pickResult.map((g) => (
                <p key={g.zoneName} className={styles.pageDesc}>
                  {pickSummaryLine(g)}
                </p>
              ))}
            </div>
            <p>
              <Link
                href={`/app/club/${clubSlug}/magazzino/distinte`}
                className={styles.btnSecondary}
              >
                Vai alle distinte
              </Link>
            </p>
          </>
        ) : null}
      </section>
    );
  }

  return null;
}
