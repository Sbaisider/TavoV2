"use client";

import { useCallback, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { PickListRow, PickListItemRow } from "@/repos/pick-lists.repo";
import type { PickList } from "@/db/schema";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialLists: PickListRow[];
};

/** Esito per-zona della generazione (contratto POST /pick-lists). */
type GeneratedSummary = {
  zoneId: string;
  zoneName: string;
  created: boolean;
  pickListId?: string;
  itemCount?: number;
  skippedReason?: "NO_DELTA" | "CAMBUSA" | "NO_STANDARDS";
};

/** Dettaglio distinta (contratto GET /pick-lists/:id). */
type PickListDetail = {
  list: PickList;
  zoneName: string;
  items: PickListItemRow[];
};

/** Esito della spunta di una riga (contratto POST /pick-lists/:id/items/:itemId). */
type CheckItemResult = {
  itemId: string;
  status: "done" | "skipped";
  transferredQty: number | null;
  movementId: string | null;
  listStatus: PickList["status"];
  idempotent: boolean;
};

type ApiErrorPayload = {
  code?: string;
  message?: string;
  details?: unknown;
};

type ApiEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: string | ApiErrorPayload };

type RowError = { message: string; available: number | null };

const ORIGIN_LABELS: Record<PickList["origin"], string> = {
  load: "Carico",
  inventory: "Inventario",
  manual: "Manuale",
};

const STATUS_LABELS: Record<PickList["status"], string> = {
  open: "Aperta",
  completed: "Completata",
  cancelled: "Annullata",
};

/** Data breve it-IT; fallback all'ISO se il parse fallisce. */
function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("it-IT");
  } catch {
    return iso;
  }
}

/** Estrae il messaggio dall'envelope di errore (stringa o payload strutturato). */
function errorMessage(error: string | ApiErrorPayload | undefined, fallback: string): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  return error.message ?? fallback;
}

/** Estrae `details.available` (giacenza disponibile) da un errore INSUFFICIENT_STOCK. */
function availableFromError(error: string | ApiErrorPayload | undefined): number | null {
  if (!error || typeof error === "string") return null;
  const details = error.details;
  if (typeof details !== "object" || details === null) return null;
  const available = (details as { available?: unknown }).available;
  return typeof available === "number" ? available : null;
}

/** Riga di riepilogo generazione per una zona. */
function summaryLabel(g: GeneratedSummary): string {
  if (g.created) {
    const n = g.itemCount ?? 0;
    return `distinta creata (${n} ${n === 1 ? "prodotto" : "prodotti"})`;
  }
  switch (g.skippedReason) {
    case "NO_DELTA":
      return "già a standard, niente da portare";
    case "CAMBUSA":
      return "esclusa: è la zona sorgente dei tavoli";
    case "NO_STANDARDS":
      return "nessuno standard impostato — impostali in Zone";
    default:
      return "nessuna distinta creata";
  }
}

function StatusBadge({ status }: { status: PickList["status"] }) {
  const cls = status === "open" ? styles.badgeActive : styles.badgeArchived;
  return <span className={cls}>{STATUS_LABELS[status]}</span>;
}

/**
 * Distinte di prelievo: lista + dettaglio con spunta touch-first.
 * SOLO alla spunta di una riga («Fatto») parte il trasferimento
 * magazzino centrale → zona: le giacenze riflettono la realtà fisica.
 */
export function DistinteClient({ clubSlug, canEdit, initialLists }: Props) {
  const [lists, setLists] = useState<PickListRow[]>(initialLists);
  const [generating, setGenerating] = useState(false);
  const [genSummary, setGenSummary] = useState<GeneratedSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  // Dettaglio: selectedId ≠ null = vista dettaglio.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PickListDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<string, RowError>>({});

  /** Ricarica la lista distinte (dopo generazione o rientro dal dettaglio). */
  const refreshLists = useCallback(async () => {
    try {
      const res = await fetch(`/api/club/${clubSlug}/pick-lists`, {
        credentials: "include",
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as ApiEnvelope<unknown> | null;
      if (res.ok && json?.ok) {
        const data = json.data as PickListRow[] | { lists?: PickListRow[] } | null;
        const rows = Array.isArray(data)
          ? data
          : data && Array.isArray(data.lists)
            ? data.lists
            : null;
        if (rows) setLists(rows);
      }
    } catch {
      // Errore di rete: si mantiene la lista già mostrata.
    }
  }, [clubSlug]);

  /** Genera le distinte per tutte le zone con standard (origin manuale). */
  async function handleGenerate() {
    setGenerating(true);
    setListError(null);
    setGenSummary(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/pick-lists`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ origin: "manual" }),
      });
      const json = (await res.json().catch(() => null)) as ApiEnvelope<{
        generated: GeneratedSummary[];
      }> | null;
      if (res.ok && json?.ok) {
        setGenSummary(json.data.generated);
        await refreshLists();
      } else {
        setListError(
          errorMessage(
            json && !json.ok ? json.error : undefined,
            "Errore durante la generazione delle distinte"
          )
        );
      }
    } catch {
      setListError("Errore di rete durante la generazione delle distinte");
    } finally {
      setGenerating(false);
    }
  }

  /** Carica il dettaglio di una distinta. */
  const loadDetail = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await fetch(`/api/club/${clubSlug}/pick-lists/${id}`, {
          credentials: "include",
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as ApiEnvelope<PickListDetail> | null;
        if (res.ok && json?.ok) {
          setDetail(json.data);
        } else {
          setDetailError(
            errorMessage(
              json && !json.ok ? json.error : undefined,
              "Impossibile caricare la distinta"
            )
          );
        }
      } catch {
        setDetailError("Errore di rete nel caricamento della distinta");
      } finally {
        setDetailLoading(false);
      }
    },
    [clubSlug]
  );

  function openDetail(id: string) {
    setSelectedId(id);
    setDetail(null);
    setItemErrors({});
    void loadDetail(id);
  }

  function backToList() {
    setSelectedId(null);
    setDetail(null);
    setItemErrors({});
    // Riallinea l'avanzamento in tabella dopo le spunte fatte nel dettaglio.
    void refreshLists();
  }

  /**
   * Spunta («Fatto») o salta una riga. È QUI che parte il trasferimento
   * centrale→zona, mai prima: il server lo registra nella stessa transazione.
   */
  async function checkItem(item: PickListItemRow, action: "done" | "skip", quantity?: number) {
    if (!selectedId) return;
    setBusyItemId(item.id);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/pick-lists/${selectedId}/items/${item.id}`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(quantity != null ? { action, quantity } : { action }),
        }
      );
      const json = (await res.json().catch(() => null)) as ApiEnvelope<CheckItemResult> | null;
      if (res.ok && json?.ok) {
        const result = json.data;
        setDetail((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            list:
              result.listStatus !== prev.list.status
                ? { ...prev.list, status: result.listStatus }
                : prev.list,
            items: prev.items.map((it) =>
              it.id === result.itemId
                ? { ...it, status: result.status, transferredQty: result.transferredQty }
                : it
            ),
          };
        });
      } else {
        const err = json && !json.ok ? json.error : undefined;
        setItemErrors((prev) => ({
          ...prev,
          [item.id]: {
            message: errorMessage(err, "Errore durante la spunta"),
            available: availableFromError(err),
          },
        }));
      }
    } catch {
      setItemErrors((prev) => ({
        ...prev,
        [item.id]: { message: "Errore di rete durante la spunta", available: null },
      }));
    } finally {
      setBusyItemId(null);
    }
  }

  // --- Vista dettaglio ---
  if (selectedId) {
    const pdfHref = `/api/club/${clubSlug}/pick-lists/${selectedId}/pdf`;
    return (
      <section>
        <header
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 16,
          }}
        >
          <button type="button" className={styles.btnSecondary} onClick={backToList}>
            ← Tutte le distinte
          </button>
          {detail ? (
            <>
              <h2 className={styles.cardTitle} style={{ margin: 0 }}>
                Distinta — {detail.zoneName}
              </h2>
              <StatusBadge status={detail.list.status} />
            </>
          ) : null}
          <a
            className={styles.btnSecondary}
            href={pdfHref}
            target="_blank"
            rel="noreferrer"
            style={{ marginLeft: "auto" }}
          >
            PDF
          </a>
        </header>

        {detailError ? <p className={styles.modalError}>{detailError}</p> : null}

        {detailLoading && !detail ? (
          <div className={styles.emptyState}>
            <p>Caricamento distinta…</p>
          </div>
        ) : null}

        {detail ? (
          <div className={styles.touchList}>
            {detail.items.map((item) => {
              const busy = busyItemId === item.id;
              const rowError = itemErrors[item.id] ?? null;
              // Quantità alternativa proposta dal server quando il centrale
              // non copre il richiesto (INSUFFICIENT_STOCK).
              const retryQty =
                rowError && rowError.available !== null && rowError.available > 0
                  ? rowError.available
                  : null;

              const metaParts: string[] = [];
              if (item.productPackSize != null && item.productPackSize > 1) {
                const cartons = Math.ceil(item.requestedQty / item.productPackSize);
                metaParts.push(
                  `${cartons} ${cartons === 1 ? "cartone" : "cartoni"} da ${item.productPackSize}`
                );
              }
              if (item.status === "done") {
                metaParts.push(`portati ${item.transferredQty ?? item.requestedQty}`);
              } else if (item.status === "skipped") {
                metaParts.push("saltato");
              }

              return (
                <div key={item.id}>
                  <div
                    className={`${styles.touchRow} ${
                      item.status !== "pending" ? styles.touchRowDone : ""
                    }`}
                  >
                    <div className={styles.touchRowMain}>
                      <span className={styles.touchRowTitle}>
                        {item.requestedQty}× {item.productName}
                        {item.productVolumeLabel ? ` ${item.productVolumeLabel}` : ""}
                      </span>
                      {metaParts.length > 0 ? (
                        <span className={styles.touchRowMeta}>{metaParts.join(" · ")}</span>
                      ) : null}
                    </div>
                    {item.status === "pending" && canEdit ? (
                      <>
                        <button
                          type="button"
                          className={`${styles.touchBtn} ${styles.touchBtnPrimary}`}
                          disabled={busy}
                          onClick={() => void checkItem(item, "done")}
                        >
                          Fatto
                        </button>
                        <button
                          type="button"
                          className={styles.touchBtn}
                          disabled={busy}
                          onClick={() => void checkItem(item, "skip")}
                        >
                          Salta
                        </button>
                      </>
                    ) : null}
                  </div>
                  {rowError ? (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "6px 12px",
                      }}
                    >
                      <p className={styles.modalError}>{rowError.message}</p>
                      {retryQty !== null && item.status === "pending" && canEdit ? (
                        <button
                          type="button"
                          className={styles.touchBtn}
                          disabled={busy}
                          onClick={() => void checkItem(item, "done", retryQty ?? undefined)}
                        >
                          Porta {retryQty}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </section>
    );
  }

  // --- Vista lista ---
  return (
    <section>
      <header className={styles.catalogoHeader}>
        <p className={styles.pageDesc}>
          Le distinte dicono cosa portare dal magazzino centrale a ogni bar per tornare agli
          standard. Spunta una riga quando hai spostato le bottiglie: il magazzino si aggiorna da
          solo.
        </p>
        {canEdit ? (
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={generating}
            onClick={() => void handleGenerate()}
          >
            {generating ? "Generazione…" : "Genera distinte"}
          </button>
        ) : null}
      </header>

      {listError ? <p className={styles.modalError}>{listError}</p> : null}

      {genSummary ? (
        <div className={styles.card} style={{ marginBottom: 16 }}>
          <div className={styles.cardTitle}>Esito generazione</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {genSummary.map((g) => (
              <li key={g.zoneId}>
                <strong>{g.zoneName}</strong>: {summaryLabel(g)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {lists.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessuna distinta. Imposta gli standard delle zone e genera la prima.</p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Zona</th>
                <th>Creata</th>
                <th>Origine</th>
                <th>Stato</th>
                <th>Avanzamento</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {lists.map((l) => (
                <tr key={l.id}>
                  <td className={styles.cellPrimary}>{l.zoneName}</td>
                  <td>{formatDate(l.createdAt)}</td>
                  <td>{ORIGIN_LABELS[l.origin]}</td>
                  <td>
                    <StatusBadge status={l.status} />
                  </td>
                  <td>
                    {l.doneItems}/{l.totalItems}
                  </td>
                  <td className={styles.tdActions}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => openDetail(l.id)}
                    >
                      Apri
                    </button>
                    <a
                      className={styles.btnSecondary}
                      href={`/api/club/${clubSlug}/pick-lists/${l.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
