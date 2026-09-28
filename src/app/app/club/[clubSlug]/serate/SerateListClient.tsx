"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import dash from "@/modules/club/reservations/ui/SerateList.module.css";
import { SerateCalendar } from "./SerateCalendar";

type EventRow = {
  id: string;
  name: string;
  dateStart: string;
  dateEnd: string;
  status: string;
  visibility: string;
  currency: string;
  formatId?: string | null;
};

type FormatRow = { id: string; name: string; description?: string | null };

type Props = {
  clubSlug: string;
  tenantId: string;
  initialEvents: EventRow[];
  initialFormats: FormatRow[];
  canManage: boolean;
};

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  draft: { bg: "var(--muted)", text: "var(--bg)" },
  scheduled: {
    bg: "color-mix(in srgb, var(--accent) 14%, var(--surface))",
    text: "color-mix(in srgb, var(--accent) 92%, var(--text))",
  },
  open: { bg: "rgba(34, 197, 94, 0.18)", text: "#86efac" },
  closed: { bg: "rgba(100, 116, 139, 0.32)", text: "var(--muted)" },
  cancelled: { bg: "rgba(239, 68, 68, 0.20)", text: "#fca5a5" },
};

const STATUS_LABELS_IT: Record<string, string> = {
  draft: "Bozza",
  scheduled: "Programmata",
  open: "Aperta",
  closed: "Chiusa",
  cancelled: "Annullata",
};

const FORMAT_FILTER_NONE = "__none__";

function parseFilterDate(isoDate: string): Date | null {
  const t = isoDate.trim();
  if (!t) return null;
  const parts = t.split("-").map((x) => parseInt(x, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function endOfFilterDay(isoDate: string): Date | null {
  const d = parseFilterDate(isoDate);
  if (!d) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function SerateListClient({ clubSlug, tenantId, initialEvents, initialFormats, canManage }: Props) {
  const router = useRouter();
  const [events, setEvents] = useState<EventRow[]>(initialEvents);
  const [formats, setFormats] = useState<FormatRow[]>(initialFormats);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  // H3: dedup transizione per-evento. Chiave stabile per eventId finché non riesce
  // (re-click dopo risposta persa non riapplica), poi rimossa al successo.
  const transitionKeysRef = useRef<Map<string, string>>(new Map());
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createLoading, setCreateLoading] = useState(false);

  // Keep in sync when parent refetches (e.g. after navigation)
  useEffect(() => {
    setEvents(initialEvents);
  }, [initialEvents]);
  useEffect(() => {
    setFormats(initialFormats);
  }, [initialFormats]);

  useEffect(() => {
    if (!showCreateForm) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setShowCreateForm(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showCreateForm]);

  const [filterName, setFilterName] = useState("");
  const [filterFormatId, setFilterFormatId] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  // B.12: vista lista (default) o calendario mensile. I filtri valgono per entrambe.
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const k of Object.keys(STATUS_STYLES)) set.add(k);
    for (const e of events) set.add(e.status);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "it"));
  }, [events]);

  const filteredEvents = useMemo(() => {
    const nameQ = filterName.trim().toLowerCase();
    const fromD = filterDateFrom ? parseFilterDate(filterDateFrom) : null;
    const toEnd = filterDateTo ? endOfFilterDay(filterDateTo) : null;

    return events.filter((ev) => {
      if (nameQ && !ev.name.toLowerCase().includes(nameQ)) return false;

      if (filterFormatId === FORMAT_FILTER_NONE) {
        if (ev.formatId) return false;
      } else if (filterFormatId && ev.formatId !== filterFormatId) return false;

      if (filterStatus && ev.status !== filterStatus) return false;

      const evT = new Date(ev.dateStart).getTime();
      if (fromD && evT < fromD.getTime()) return false;
      if (toEnd && evT > toEnd.getTime()) return false;

      return true;
    });
  }, [events, filterName, filterFormatId, filterDateFrom, filterDateTo, filterStatus]);

  const hasActiveFilters =
    filterName.trim() !== "" ||
    filterFormatId !== "" ||
    filterDateFrom !== "" ||
    filterDateTo !== "" ||
    filterStatus !== "";

  const kpiOpen = useMemo(() => filteredEvents.filter((e) => e.status === "open").length, [filteredEvents]);
  const kpiScheduled = useMemo(
    () => filteredEvents.filter((e) => e.status === "scheduled").length,
    [filteredEvents]
  );

  async function refetchEvents() {
    // Resiliente: un errore di rete non deve propagare né lasciare la lista
    // in stato incoerente silenzioso. In peggiore dei casi resta la lista
    // precedente e l'azione mostra comunque il proprio esito.
    try {
      const res = await fetch(`/api/events?tenantId=${encodeURIComponent(tenantId)}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (data?.ok && Array.isArray(data.data)) setEvents(data.data);
    } catch {
      // L'azione (transition/delete) ha già mostrato il proprio esito via alert;
      // qui un fallimento di refetch lascia solo la lista non aggiornata.
      console.error("refetchEvents fallito: elenco serate potrebbe essere stale");
    }
  }

  async function handleTransition(eventId: string, newStatus: "open" | "closed", eventName: string) {
    const label = eventName.trim() || "questa serata";
    const openMsg =
      `Aprire la serata «${label}»? Potrai gestire tavoli, prenotazioni e stato live. ` +
      "Per ogni club può esserci una sola serata aperta.";
    const closeMsg =
      `Chiudere la serata «${label}»? Non sarà più possibile aggiungere o modificare prenotazioni ` +
      "né aggiornare lo stato live sui tavoli; potrai solo consultare i dati.";
    if (newStatus === "open") {
      if (!window.confirm(openMsg)) return;
    } else {
      if (!window.confirm(closeMsg)) return;
    }
    setTransitioningId(eventId);
    const keyMap = transitionKeysRef.current;
    const idemKey = keyMap.get(eventId) ?? crypto.randomUUID();
    keyMap.set(eventId, idemKey);
    try {
      const res = await fetch(`/api/events/${eventId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idemKey },
        body: JSON.stringify({ status: newStatus }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
        keyMap.delete(eventId);
        await refetchEvents();
        return;
      }
      const conflictMessage =
        "Esiste già una serata aperta per questo locale. Chiudi prima la serata attiva per poterne aprire un'altra.";
      const msg =
        res.status === 409 && data?.error?.code === "OPEN_EVENT_CONFLICT"
          ? conflictMessage
          : data?.error?.message ?? data?.error ?? "Errore";
      alert(msg);
    } finally {
      setTransitioningId(null);
    }
  }

  async function handleDelete(eventId: string, eventName: string) {
    if (!confirm(`Eliminare la serata "${eventName}"? Questa azione non può essere annullata.`)) return;
    setDeletingId(eventId);
    try {
      const res = await fetch(`/api/events/${eventId}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
        await refetchEvents();
        return;
      }
      const msg = data?.error?.message ?? data?.error ?? "Errore";
      alert(msg);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      <header className={dash.hero}>
        <div className={dash.heroText}>
          <h1 className={dash.heroTitle}>Serate</h1>
        </div>
        {canManage ? (
          <div className={dash.heroActions}>
            <button
              type="button"
              className={dash.ctaPrimary}
              onClick={() => setShowCreateForm(true)}
              aria-haspopup="dialog"
              aria-expanded={showCreateForm}
            >
              Crea serata
            </button>
          </div>
        ) : null}
      </header>

      {showCreateForm && canManage ? (
        <div
          className={dash.createModalRoot}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-serata-heading"
        >
          <button
            type="button"
            className={dash.createModalBackdrop}
            aria-label="Chiudi"
            onClick={() => setShowCreateForm(false)}
          />
          <div
            className={dash.createModalPanel}
            onClick={(e) => e.stopPropagation()}
          >
            <CreateEventForm
              modal
              tenantId={tenantId}
              clubSlug={clubSlug}
              formats={formats}
              onFormatsChange={setFormats}
              onSuccess={() => {
                setShowCreateForm(false);
                router.refresh();
              }}
              onCancel={() => setShowCreateForm(false)}
              error={createError}
              setError={setCreateError}
              loading={createLoading}
              setLoading={setCreateLoading}
            />
          </div>
        </div>
      ) : null}

      {events.length > 0 ? (
        <div className={dash.canvas}>
          <div className={dash.statRail}>
            <div className={`${dash.statItem} ${dash.statItemFeatured}`}>
              <span className={dash.statValue}>{events.length}</span>
              <span className={dash.statLabel}>Totale</span>
            </div>
            <div className={dash.statItem}>
              <span className={dash.statValue}>{filteredEvents.length}</span>
              <span className={dash.statLabel}>In vista</span>
            </div>
            <div className={dash.statItem}>
              <span className={dash.statValue}>{kpiOpen}</span>
              <span className={dash.statLabel}>Aperte</span>
            </div>
            <div className={dash.statItem}>
              <span className={dash.statValue}>{kpiScheduled}</span>
              <span className={dash.statLabel}>Programmate</span>
            </div>
          </div>

          <section className={dash.filterZone} aria-label="Filtri elenco serate">
            <div className={dash.filterInner}>
              <div className={dash.filterGrid}>
                <div className={`${dash.filterField} ${dash.filterCellName}`}>
                <label className={dash.filterLabel} htmlFor="serate-filter-name">
                  Nome
                </label>
                <input
                  id="serate-filter-name"
                  type="search"
                  className={dash.filterControl}
                  placeholder="Cerca per nome…"
                  value={filterName}
                  onChange={(e) => setFilterName(e.target.value)}
                  autoComplete="off"
                />
                </div>
                <div className={`${dash.filterField} ${dash.filterCellFormat}`}>
                <label className={dash.filterLabel} htmlFor="serate-filter-format">
                  Format
                </label>
                <select
                  id="serate-filter-format"
                  className={dash.filterSelect}
                  value={filterFormatId}
                  onChange={(e) => setFilterFormatId(e.target.value)}
                >
                  <option value="">Tutti i format</option>
                  <option value={FORMAT_FILTER_NONE}>Senza format</option>
                  {formats.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={`${dash.filterField} ${dash.filterCellStatus}`}>
                <label className={dash.filterLabel} htmlFor="serate-filter-status">
                  Stato
                </label>
                <select
                  id="serate-filter-status"
                  className={dash.filterSelect}
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                >
                  <option value="">Tutti gli stati</option>
                  {statusOptions.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS_IT[st] ?? st}
                    </option>
                  ))}
                </select>
                </div>
                <div className={`${dash.filterField} ${dash.filterCellDate}`}>
                  <label className={dash.filterLabel} htmlFor="serate-filter-dfrom">
                    Data inizio
                  </label>
                  <input
                    id="serate-filter-dfrom"
                    type="date"
                    className={dash.filterControl}
                    value={filterDateFrom}
                    onChange={(e) => setFilterDateFrom(e.target.value)}
                    aria-label="Data inizio"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: "var(--space-1)",
          marginBottom: "var(--space-2)",
        }}
      >
        {(["list", "calendar"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            aria-pressed={viewMode === mode}
            style={{
              background: viewMode === mode ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "var(--bg-elev)",
              color: viewMode === mode ? "var(--accent)" : "var(--muted)",
              border: `1px solid ${viewMode === mode ? "color-mix(in srgb, var(--accent) 40%, var(--line))" : "var(--line)"}`,
              borderRadius: "var(--r-s)",
              padding: "var(--space-1) var(--space-3)",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {mode === "list" ? "Lista" : "Calendario"}
          </button>
        ))}
      </div>

      {viewMode === "calendar" ? (
        <SerateCalendar clubSlug={clubSlug} events={filteredEvents} />
      ) : (
      <div className={dash.tableSection}>
        {events.length === 0 ? (
          <div className={dash.tableFrame}>
            <p className={dash.emptyPanel}>
              <strong>Nessuna serata</strong>
            </p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className={dash.tableFrame}>
            <p className={dash.emptyState}>
              <strong>Nessun risultato</strong>
              Prova a modificare i filtri.
            </p>
          </div>
        ) : (
          <>
            <div className={dash.tableFrame}>
              <div className={dash.tableScroll}>
                <table className={dash.dataTable}>
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Format</th>
                      <th>Data inizio</th>
                      <th>Stato</th>
                      <th>Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEvents.map((ev) => {
                      const detailHref = `/app/club/${clubSlug}/serate/${ev.id}`;
                      const formatName = ev.formatId ? formats.find((f) => f.id === ev.formatId)?.name ?? "—" : "—";
                      return (
                        <tr key={ev.id}>
                          <td className={dash.cellName}>{ev.name}</td>
                          <td className={dash.cellMuted}>{formatName}</td>
                          <td className={dash.cellMuted}>
                            {new Date(ev.dateStart).toLocaleString("it-IT", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </td>
                          <td>
                            <span className={dash.badge} data-status={ev.status}>
                              {STATUS_LABELS_IT[ev.status] ?? ev.status}
                            </span>
                          </td>
                          <td>
                            <span className={dash.cellActions}>
                              {ev.status === "scheduled" && canManage && (
                                <button
                                  type="button"
                                  className={`btn small ${dash.actPrimary}`}
                                  disabled={!!transitioningId}
                                  onClick={() => handleTransition(ev.id, "open", ev.name)}
                                >
                                  {transitioningId === ev.id ? "..." : "Apri"}
                                </button>
                              )}
                              {ev.status === "open" && canManage && (
                                <button
                                  type="button"
                                  className={`btn small ${dash.actPrimary}`}
                                  disabled={!!transitioningId}
                                  onClick={() => handleTransition(ev.id, "closed", ev.name)}
                                >
                                  {transitioningId === ev.id ? "..." : "Chiudi"}
                                </button>
                              )}
                              {(ev.status === "draft" || ev.status === "scheduled") && canManage && (
                                <button
                                  type="button"
                                  className={`btn small ${dash.actDanger}`}
                                  disabled={!!deletingId}
                                  onClick={() => handleDelete(ev.id, ev.name)}
                                >
                                  {deletingId === ev.id ? "..." : "Elimina"}
                                </button>
                              )}
                              {(ev.status === "open" || ev.status === "closed" || ev.status === "cancelled") && (
                                <Link href={detailHref} className={`btn small ${dash.actNeutral}`}>
                                  Dettaglio
                                </Link>
                              )}
                              {(ev.status === "draft" || ev.status === "scheduled") && (
                                <Link href={detailHref} className={`btn small ${dash.actNeutral}`}>
                                  Dettaglio
                                </Link>
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {hasActiveFilters ? (
                <div className={dash.tableFooter}>
                  Risultato filtrato: <strong>{filteredEvents.length}</strong> di {events.length} serate
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>
      )}
    </>
  );
}

type CreateEventFormProps = {
  modal?: boolean;
  tenantId: string;
  clubSlug: string;
  formats: FormatRow[];
  onFormatsChange: (formats: FormatRow[]) => void;
  onSuccess: () => void;
  onCancel: () => void;
  error: string | null;
  setError: (s: string | null) => void;
  loading: boolean;
  setLoading: (v: boolean) => void;
};

function CreateEventForm({
  modal = false,
  tenantId,
  clubSlug,
  formats,
  onFormatsChange,
  onSuccess,
  onCancel,
  error,
  setError,
  loading,
  setLoading,
}: CreateEventFormProps) {
  const [name, setName] = useState("");
  const [dateStart, setDateStart] = useState("");
  const [dateEnd, setDateEnd] = useState("");
  const [locationId, setLocationId] = useState("");
  const [formatId, setFormatId] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "UNLISTED" | "PRIVATE">("PUBLIC");
  const [currency, setCurrency] = useState("EUR");
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const [showNewFormat, setShowNewFormat] = useState(false);
  const [newFormatName, setNewFormatName] = useState("");
  const [newFormatDescription, setNewFormatDescription] = useState("");
  const [creatingFormat, setCreatingFormat] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/locations?tenantId=${encodeURIComponent(tenantId)}`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok && Array.isArray(data.data)) setLocations(data.data);
      });
  }, [tenantId]);

  async function handleAddFormat() {
    if (!newFormatName.trim()) return;
    setFormatError(null);
    setCreatingFormat(true);
    try {
      const res = await fetch("/api/formats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          name: newFormatName.trim(),
          description: newFormatDescription.trim() || undefined,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data) {
        onFormatsChange([...formats, { id: data.data.id, name: data.data.name, description: data.data.description ?? null }]);
        setFormatId(data.data.id);
        setNewFormatName("");
        setNewFormatDescription("");
        setShowNewFormat(false);
      } else {
        const code = data?.error?.code;
        const msg = data?.error?.message ?? data?.error;
        setFormatError(
          code === "DUPLICATE_FORMAT_NAME" || (typeof msg === "string" && msg.includes("esiste già"))
            ? "Un format con questo nome esiste già"
            : typeof msg === "string"
              ? msg
              : "Errore durante la creazione del format"
        );
      }
    } finally {
      setCreatingFormat(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !dateStart || !dateEnd || !locationId) {
      setError("Compila tutti i campi obbligatori.");
      return;
    }
    // Coerenza date lato client: fine > inizio (il server ri-valida comunque).
    if (new Date(dateEnd).getTime() <= new Date(dateStart).getTime()) {
      setError("La data di fine deve essere successiva all'inizio.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          locationId,
          name: name.trim(),
          dateStart: new Date(dateStart).toISOString(),
          dateEnd: new Date(dateEnd).toISOString(),
          visibility,
          currency,
          ...(formatId.trim() ? { formatId: formatId.trim() } : {}),
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data?.id) {
        const eventId = data.data.id;
        onSuccess();
        window.location.href = `/app/club/${clubSlug}/serate/${eventId}`;
        return;
      }
      const msg = data?.error?.message ?? data?.error ?? "Errore durante la creazione";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className={`${styles.card} ${modal ? dash.createModalCard : ""}`}
      style={modal ? undefined : { maxWidth: "32rem", marginTop: "var(--space-4)" }}
    >
      <h2
        className={styles.cardTitle}
        id={modal ? "create-serata-heading" : undefined}
        style={{ marginBottom: modal ? "var(--space-3)" : "var(--space-4)" }}
      >
        Nuova serata
      </h2>
      <form className={modal ? dash.createFormFormModal : styles.formStack} onSubmit={handleSubmit}>
        {modal ? (
          <>
            <div className={dash.createFormLayout}>
              <div className={dash.createFormRowFull}>
                <div className={styles.field}>
                  <label htmlFor="ev-name" className={styles.fieldLabel}>
                    Nome
                  </label>
                  <input
                    id="ev-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={styles.fieldInput}
                    placeholder="Es. Serata Test"
                    required
                  />
                </div>
              </div>
              <div className={dash.createFormRow2}>
                <div className={styles.field}>
                  <label htmlFor="ev-dateStart" className={styles.fieldLabel}>
                    Data e ora inizio
                  </label>
                  <input
                    id="ev-dateStart"
                    type="datetime-local"
                    value={dateStart}
                    onChange={(e) => setDateStart(e.target.value)}
                    className={styles.fieldInput}
                    required
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor="ev-dateEnd" className={styles.fieldLabel}>
                    Data e ora fine
                  </label>
                  <input
                    id="ev-dateEnd"
                    type="datetime-local"
                    value={dateEnd}
                    onChange={(e) => setDateEnd(e.target.value)}
                    className={styles.fieldInput}
                    required
                  />
                </div>
              </div>
              <div className={dash.createFormRow2}>
                <div className={styles.field}>
                  <label htmlFor="ev-location" className={styles.fieldLabel}>
                    Sede / Location
                  </label>
                  <select
                    id="ev-location"
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    className={styles.fieldSelect}
                    required
                  >
                    <option value="">Seleziona sede...</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={`${styles.field} ${dash.createFormFormatCol}`}>
                  <label htmlFor="ev-format" className={styles.fieldLabel}>
                    Format (opzionale)
                  </label>
                  <select
                    id="ev-format"
                    value={formatId}
                    onChange={(e) => setFormatId(e.target.value)}
                    className={styles.fieldSelect}
                  >
                    <option value="">Nessun format</option>
                    {formats.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  {!showNewFormat ? (
                    <span className={`${dash.cellActions} ${dash.cellActionsInlineStart}`}>
                      <button
                        type="button"
                        className={`btn small ${dash.actNeutral} ${dash.createFormAddFormatBtn}`}
                        onClick={() => {
                          setShowNewFormat(true);
                          setFormatError(null);
                        }}
                      >
                        Aggiungi format
                      </button>
                    </span>
                  ) : (
                    <div
                      style={{
                        marginTop: "var(--space-2)",
                        padding: "var(--space-3)",
                        border: "1px solid var(--line)",
                        borderRadius: "var(--r-m)",
                      }}
                    >
                      {formatError && (
                        <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginBottom: "var(--space-2)" }}>{formatError}</p>
                      )}
                      <input
                        type="text"
                        value={newFormatName}
                        onChange={(e) => setNewFormatName(e.target.value)}
                        className={styles.fieldInput}
                        placeholder="Nome format"
                        style={{ marginBottom: "var(--space-2)" }}
                      />
                      <input
                        type="text"
                        value={newFormatDescription}
                        onChange={(e) => setNewFormatDescription(e.target.value)}
                        className={styles.fieldInput}
                        placeholder="Descrizione (opzionale)"
                        style={{ marginBottom: "var(--space-2)" }}
                      />
                      <span className={dash.cellActions}>
                        <button
                          type="button"
                          className={`btn small ${dash.actPrimary}`}
                          disabled={creatingFormat || !newFormatName.trim()}
                          onClick={handleAddFormat}
                        >
                          {creatingFormat ? "..." : "Crea format"}
                        </button>
                        <button
                          type="button"
                          className={`btn small ${dash.actNeutral}`}
                          onClick={() => {
                            setShowNewFormat(false);
                            setNewFormatName("");
                            setNewFormatDescription("");
                          }}
                        >
                          Annulla
                        </button>
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className={dash.createFormRow2}>
                <div className={styles.field}>
                  <label htmlFor="ev-visibility" className={styles.fieldLabel}>
                    Visibilità
                  </label>
                  <select
                    id="ev-visibility"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as "PUBLIC" | "UNLISTED" | "PRIVATE")}
                    className={styles.fieldSelect}
                  >
                    <option value="PUBLIC">Pubblica</option>
                    <option value="UNLISTED">Non in elenco</option>
                    <option value="PRIVATE">Privata</option>
                  </select>
                </div>
                <div className={styles.field}>
                  <label htmlFor="ev-currency" className={styles.fieldLabel}>
                    Valuta
                  </label>
                  <input
                    id="ev-currency"
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className={styles.fieldInput}
                    placeholder="EUR"
                  />
                </div>
              </div>
              {error ? (
                <div className={dash.createFormRowFull}>
                  <p style={{ color: "var(--error, #ef4444)", fontSize: 14, margin: 0 }}>{error}</p>
                </div>
              ) : null}
            </div>
            <div className={`${dash.createFormActions} ${dash.cellActions} ${dash.cellActionsInlineStart}`}>
              <button type="submit" className={`btn small ${dash.actPrimary}`} disabled={loading}>
                {loading ? "Creazione..." : "Crea serata"}
              </button>
              <button type="button" className={`btn small ${dash.actNeutral}`} onClick={onCancel}>
                Annulla
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.field}>
              <label htmlFor="ev-name" className={styles.fieldLabel}>
                Nome
              </label>
              <input
                id="ev-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={styles.fieldInput}
                placeholder="Es. Serata Test"
                required
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="ev-dateStart" className={styles.fieldLabel}>
                Data e ora inizio
              </label>
              <input
                id="ev-dateStart"
                type="datetime-local"
                value={dateStart}
                onChange={(e) => setDateStart(e.target.value)}
                className={styles.fieldInput}
                required
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="ev-dateEnd" className={styles.fieldLabel}>
                Data e ora fine
              </label>
              <input
                id="ev-dateEnd"
                type="datetime-local"
                value={dateEnd}
                onChange={(e) => setDateEnd(e.target.value)}
                className={styles.fieldInput}
                required
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="ev-location" className={styles.fieldLabel}>
                Sede / Location
              </label>
              <select
                id="ev-location"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className={styles.fieldSelect}
                required
              >
                <option value="">Seleziona sede...</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="ev-format" className={styles.fieldLabel}>
                Format (opzionale)
              </label>
              <select
                id="ev-format"
                value={formatId}
                onChange={(e) => setFormatId(e.target.value)}
                className={styles.fieldSelect}
              >
                <option value="">Nessun format</option>
                {formats.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              {!showNewFormat ? (
                <div style={{ marginTop: "var(--space-2)" }}>
                  <button
                    type="button"
                    className={`btn small ${dash.actNeutral}`}
                    onClick={() => {
                      setShowNewFormat(true);
                      setFormatError(null);
                    }}
                  >
                    Aggiungi format
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    marginTop: "var(--space-3)",
                    padding: "var(--space-3)",
                    border: "1px solid var(--line)",
                    borderRadius: "var(--r-m)",
                  }}
                >
                  {formatError && (
                    <p style={{ color: "var(--error, #ef4444)", fontSize: 14, marginBottom: "var(--space-2)" }}>{formatError}</p>
                  )}
                  <input
                    type="text"
                    value={newFormatName}
                    onChange={(e) => setNewFormatName(e.target.value)}
                    className={styles.fieldInput}
                    placeholder="Nome format"
                    style={{ marginBottom: "var(--space-2)" }}
                  />
                  <input
                    type="text"
                    value={newFormatDescription}
                    onChange={(e) => setNewFormatDescription(e.target.value)}
                    className={styles.fieldInput}
                    placeholder="Descrizione (opzionale)"
                    style={{ marginBottom: "var(--space-2)" }}
                  />
                  <span className={dash.cellActions}>
                    <button
                      type="button"
                      className={`btn small ${dash.actPrimary}`}
                      disabled={creatingFormat || !newFormatName.trim()}
                      onClick={handleAddFormat}
                    >
                      {creatingFormat ? "..." : "Crea format"}
                    </button>
                    <button
                      type="button"
                      className={`btn small ${dash.actNeutral}`}
                      onClick={() => {
                        setShowNewFormat(false);
                        setNewFormatName("");
                        setNewFormatDescription("");
                      }}
                    >
                      Annulla
                    </button>
                  </span>
                </div>
              )}
            </div>
            <div className={styles.field}>
              <label htmlFor="ev-visibility" className={styles.fieldLabel}>
                Visibilità
              </label>
              <select
                id="ev-visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as "PUBLIC" | "UNLISTED" | "PRIVATE")}
                className={styles.fieldSelect}
              >
                <option value="PUBLIC">Pubblica</option>
                <option value="UNLISTED">Non in elenco</option>
                <option value="PRIVATE">Privata</option>
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="ev-currency" className={styles.fieldLabel}>
                Valuta
              </label>
              <input
                id="ev-currency"
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={styles.fieldInput}
                placeholder="EUR"
              />
            </div>
            {error ? (
              <p style={{ color: "var(--error, #ef4444)", fontSize: 14, margin: 0 }}>{error}</p>
            ) : null}
            <div className={dash.cellActions} style={{ marginTop: "var(--space-4)", justifyContent: "flex-start", gap: "var(--space-3)" }}>
              <button type="submit" className={`btn small ${dash.actPrimary}`} disabled={loading}>
                {loading ? "Creazione..." : "Crea serata"}
              </button>
              <button type="button" className={`btn small ${dash.actNeutral}`} onClick={onCancel}>
                Annulla
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
