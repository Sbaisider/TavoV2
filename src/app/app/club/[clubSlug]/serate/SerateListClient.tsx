"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "../../club.module.css";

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
  scheduled: { bg: "rgba(59, 130, 246, 0.25)", text: "#93c5fd" },
  open: { bg: "rgba(34, 197, 94, 0.25)", text: "#86efac" },
  closed: { bg: "rgba(100, 116, 139, 0.4)", text: "var(--muted)" },
  cancelled: { bg: "rgba(239, 68, 68, 0.25)", text: "#fca5a5" },
};

export function SerateListClient({ clubSlug, tenantId, initialEvents, initialFormats, canManage }: Props) {
  const router = useRouter();
  const [events, setEvents] = useState<EventRow[]>(initialEvents);
  const [formats, setFormats] = useState<FormatRow[]>(initialFormats);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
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

  async function refetchEvents() {
    const res = await fetch(`/api/events?tenantId=${encodeURIComponent(tenantId)}`, { credentials: "same-origin" });
    const data = await res.json();
    if (data?.ok && Array.isArray(data.data)) setEvents(data.data);
  }

  async function handleTransition(eventId: string, newStatus: "open" | "closed") {
    setTransitioningId(eventId);
    try {
      const res = await fetch(`/api/events/${eventId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data.ok) {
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
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)", marginTop: "var(--space-4)", flexWrap: "wrap" }}>
        {canManage && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowCreateForm((v) => !v)}
            aria-expanded={showCreateForm}
          >
            Crea serata
          </button>
        )}
      </div>

      {showCreateForm && canManage && (
        <CreateEventForm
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
      )}

      <div className={styles.sectionStack} style={{ marginTop: "var(--space-6)" }}>
        {events.length === 0 ? (
          <p className={styles.pageDesc}>Nessuna serata. {canManage ? "Clicca su Crea serata per aggiungerne una." : ""}</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)", textAlign: "left" }}>
                  <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600, color: "var(--muted)" }}>Nome</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600, color: "var(--muted)" }}>Format</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600, color: "var(--muted)" }}>Data inizio</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600, color: "var(--muted)" }}>Stato</th>
                  <th style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600, color: "var(--muted)" }}>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => {
                  const style = STATUS_STYLES[ev.status] ?? STATUS_STYLES.draft;
                  const detailHref = `/app/club/${clubSlug}/serate/${ev.id}`;
                  const formatName = ev.formatId ? formats.find((f) => f.id === ev.formatId)?.name ?? "—" : "—";
                  return (
                    <tr key={ev.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>{ev.name}</td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--muted)" }}>{formatName}</td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--muted)" }}>
                        {new Date(ev.dateStart).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                      </td>
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: "var(--r-m)",
                            fontSize: 12,
                            fontWeight: 600,
                            backgroundColor: style.bg,
                            color: style.text,
                          }}
                        >
                          {ev.status}
                        </span>
                      </td>
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                        <span style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                          {ev.status === "scheduled" && canManage && (
                            <button
                              type="button"
                              className="btn small"
                              disabled={!!transitioningId}
                              onClick={() => handleTransition(ev.id, "open")}
                            >
                              {transitioningId === ev.id ? "..." : "Apri"}
                            </button>
                          )}
                          {ev.status === "open" && canManage && (
                            <button
                              type="button"
                              className="btn small"
                              disabled={!!transitioningId}
                              onClick={() => handleTransition(ev.id, "closed")}
                            >
                              {transitioningId === ev.id ? "..." : "Chiudi"}
                            </button>
                          )}
                          {(ev.status === "draft" || ev.status === "scheduled") && canManage && (
                            <button
                              type="button"
                              className="btn small"
                              disabled={!!deletingId}
                              onClick={() => handleDelete(ev.id, ev.name)}
                              style={{ color: "var(--error, #dc2626)" }}
                            >
                              {deletingId === ev.id ? "..." : "Elimina"}
                            </button>
                          )}
                          {(ev.status === "open" || ev.status === "closed" || ev.status === "cancelled") && (
                            <Link href={detailHref} className="btn small">
                              Dettaglio
                            </Link>
                          )}
                          {(ev.status === "draft" || ev.status === "scheduled") && (
                            <Link href={detailHref} className="btn small">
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
        )}
      </div>
    </>
  );
}

type CreateEventFormProps = {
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
    <div className={styles.card} style={{ maxWidth: "32rem", marginTop: "var(--space-4)" }}>
      <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-4)" }}>
        Nuova serata
      </h2>
      <form className={styles.formStack} onSubmit={handleSubmit}>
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
            <button
              type="button"
              className="btn small"
              style={{ marginTop: "var(--space-2)" }}
              onClick={() => { setShowNewFormat(true); setFormatError(null); }}
            >
              Aggiungi format
            </button>
          ) : (
            <div style={{ marginTop: "var(--space-3)", padding: "var(--space-3)", border: "1px solid var(--line)", borderRadius: "var(--r-m)" }}>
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
              <span style={{ display: "flex", gap: "var(--space-2)" }}>
                <button type="button" className="btn small" disabled={creatingFormat || !newFormatName.trim()} onClick={handleAddFormat}>
                  {creatingFormat ? "..." : "Crea format"}
                </button>
                <button type="button" className="btn small" onClick={() => { setShowNewFormat(false); setNewFormatName(""); setNewFormatDescription(""); }}>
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
        {error && (
          <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>
        )}
        <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? "Creazione..." : "Crea serata"}
          </button>
          <button type="button" className="btn small" onClick={onCancel}>
            Annulla
          </button>
        </div>
      </form>
    </div>
  );
}
