"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { QrScanButton } from "./QrScanButton";
import { useIdempotencyKey } from "@/lib/client/use-idempotency-key";

/**
 * Liste PR della serata (F6): gestione liste + entries con approvazione e
 * check-in, più box cassa per check-in rapido da codice/QR.
 *
 * Azioni entry: riusa le API staff esistenti
 *   POST /api/staff/pr-entries/[id]/approve|reject|checkin
 * Liste e ospiti: API club
 *   GET/POST /api/club/[slug]/pr-lists, GET/POST .../pr-lists/[id]/entries
 * Cassa: POST /api/club/[slug]/pr-checkin { code }
 */

export type ListaEventOption = {
  id: string;
  name: string;
  dateLabel: string;
  status: string;
};

export type PrListRow = {
  id: string;
  name: string;
  visibility: "PUBLIC" | "LINK_ONLY" | "STAFF_ONLY";
  counts: { requested: number; approved: number; checkedIn: number; rejected: number; paxApproved: number };
};

export type PrEntryRow = {
  id: string;
  status: string;
  pax: number;
  guestLabel: string;
  isGuest: boolean;
  checkinCode: string | null;
  createdAt: string;
};

const ENTRY_STATUS_STYLE: Record<string, { label: string; color: string }> = {
  REQUESTED: { label: "Richiesta", color: "var(--accent)" },
  APPROVED: { label: "Approvata", color: "#6ad4ff" },
  CHECKED_IN: { label: "Entrato", color: "#5ee08b" },
  REJECTED: { label: "Rifiutata", color: "#f87171" },
  CANCELLED: { label: "Annullata", color: "var(--muted)" },
};

function EntryStatusBadge({ status }: { status: string }) {
  const s = ENTRY_STATUS_STYLE[status] ?? { label: status, color: "var(--muted)" };
  return (
    <span
      style={{
        display: "inline-flex",
        padding: "3px 10px",
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        color: s.color,
        background: `color-mix(in srgb, ${s.color} 10%, transparent)`,
        border: `1px solid color-mix(in srgb, ${s.color} 40%, var(--line))`,
        borderRadius: 999,
      }}
    >
      {s.label}
    </span>
  );
}

const VISIBILITY_LABELS: Record<PrListRow["visibility"], string> = {
  PUBLIC: "Pubblica",
  LINK_ONLY: "Solo link",
  STAFF_ONLY: "Solo staff",
};

const cellStyle = { padding: "var(--space-3) var(--space-4)" } as const;

type CheckinFeedback =
  | { kind: "ok"; guestLabel: string; pax: number; listName: string }
  | { kind: "error"; message: string };

export function ListePrClient({
  clubSlug,
  events,
  selectedEventId,
  initialLists,
  canManage,
  serataIsOpen,
}: {
  clubSlug: string;
  events: ListaEventOption[];
  selectedEventId: string | null;
  initialLists: PrListRow[];
  canManage: boolean;
  serataIsOpen: boolean;
}) {
  const router = useRouter();
  const [lists, setLists] = useState<PrListRow[]>(initialLists);
  const [selectedListId, setSelectedListId] = useState<string | null>(initialLists[0]?.id ?? null);
  const [entries, setEntries] = useState<PrEntryRow[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);

  // Cassa
  const [checkinCode, setCheckinCode] = useState("");
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [checkinFeedback, setCheckinFeedback] = useState<CheckinFeedback | null>(null);
  const checkinInputRef = useRef<HTMLInputElement | null>(null);
  // H2: dedup check-in. Chiave stabile finché lo scan non riesce (re-scan dopo risposta
  // persa non fa doppio check-in); reset al successo → il codice successivo è nuovo.
  const { key: checkinKey, reset: resetCheckinKey } = useIdempotencyKey();

  const refreshLists = useCallback(async () => {
    if (!selectedEventId) return;
    const res = await fetch(
      `/api/club/${clubSlug}/pr-lists?eventId=${encodeURIComponent(selectedEventId)}`,
      { credentials: "include", cache: "no-store" }
    );
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && Array.isArray(json.data?.lists)) {
      setLists(json.data.lists as PrListRow[]);
    }
  }, [clubSlug, selectedEventId]);

  const refreshEntries = useCallback(async () => {
    if (!selectedListId) {
      setEntries([]);
      return;
    }
    setEntriesLoading(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/pr-lists/${selectedListId}/entries`, {
        credentials: "include",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && Array.isArray(json.data?.entries)) {
        setEntries(json.data.entries as PrEntryRow[]);
      }
    } finally {
      setEntriesLoading(false);
    }
  }, [clubSlug, selectedListId]);

  useEffect(() => {
    void refreshEntries();
  }, [refreshEntries]);

  async function entryAction(entryId: string, action: "approve" | "reject" | "checkin") {
    setBusyEntryId(entryId);
    setError(null);
    try {
      const res = await fetch(`/api/staff/pr-entries/${entryId}/${action}`, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message ?? json?.error ?? "Operazione fallita");
        return;
      }
      await Promise.all([refreshEntries(), refreshLists()]);
    } finally {
      setBusyEntryId(null);
    }
  }

  const submitCheckin = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code || checkinBusy) return;
      setCheckinBusy(true);
      setCheckinFeedback(null);
      try {
        const res = await fetch(`/api/club/${clubSlug}/pr-checkin`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": checkinKey() },
          credentials: "include",
          body: JSON.stringify({ code }),
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.ok && json.data?.entry) {
          resetCheckinKey();
          const entry = json.data.entry as { guestLabel: string; pax: number; listName: string };
          setCheckinFeedback({ kind: "ok", ...entry });
          setCheckinCode("");
          await Promise.all([refreshEntries(), refreshLists()]);
        } else {
          setCheckinFeedback({
            kind: "error",
            message: json?.error?.message ?? "Codice non valido",
          });
        }
      } catch {
        setCheckinFeedback({ kind: "error", message: "Errore di rete" });
      } finally {
        setCheckinBusy(false);
        checkinInputRef.current?.focus();
      }
    },
    [checkinBusy, clubSlug, refreshEntries, refreshLists, checkinKey, resetCheckinKey]
  );

  function handleCheckinSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitCheckin(checkinCode);
  }

  // QR letto dalla fotocamera → stesso flusso del codice digitato.
  const handleScan = useCallback((code: string) => void submitCheckin(code), [submitCheckin]);

  if (events.length === 0) {
    return (
      <p className={styles.pageDesc}>
        Nessuna serata. Crea una serata da <strong>Serate</strong> per gestire le liste.
      </p>
    );
  }

  const selectedList = lists.find((l) => l.id === selectedListId) ?? null;
  const visibleEntries =
    statusFilter === "ALL" ? entries : entries.filter((en) => en.status === statusFilter);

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
        <label htmlFor="liste-serata-select" className={styles.pageDesc} style={{ margin: 0 }}>
          Serata
        </label>
        <select
          id="liste-serata-select"
          value={selectedEventId ?? ""}
          onChange={(e) =>
            router.push(`/app/club/${clubSlug}/liste?serata=${encodeURIComponent(e.target.value)}`)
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
              {e.status === "open" ? " · APERTA" : e.status === "scheduled" ? " · programmata" : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Cassa: check-in rapido da codice/QR. Solo serata aperta. */}
      {serataIsOpen && canManage ? (
        <section
          style={{
            border: "1px solid var(--line)",
            borderRadius: "var(--r-m)",
            padding: "var(--space-4)",
            marginBottom: "var(--space-6)",
            background: "var(--bg-elev)",
          }}
        >
          <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", marginBottom: "var(--space-2)" }}>
            Cassa — check-in ingresso
          </h2>
          <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
            Scansiona il QR del cliente con la fotocamera, usa un lettore QR
            (scrive il codice e invia) oppure digita il codice a mano.
          </p>
          <form
            onSubmit={handleCheckinSubmit}
            style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", alignItems: "center" }}
          >
            <input
              ref={checkinInputRef}
              value={checkinCode}
              onChange={(e) => setCheckinCode(e.target.value.toUpperCase())}
              placeholder="Codice ingresso (es. 7K2MQ4ZD)"
              autoComplete="off"
              spellCheck={false}
              maxLength={16}
              style={{
                background: "var(--bg)",
                color: "var(--text)",
                border: "1px solid var(--line)",
                borderRadius: "var(--r-s)",
                padding: "var(--space-2) var(--space-3)",
                fontSize: 16,
                letterSpacing: "0.12em",
                fontVariantNumeric: "tabular-nums",
                minWidth: 240,
                textTransform: "uppercase",
              }}
            />
            <button
              type="submit"
              className={`${styles.btnPrimary} ${styles.btnLg}`}
              disabled={checkinBusy || checkinCode.trim().length === 0}
            >
              {checkinBusy ? "Verifica…" : "Check-in"}
            </button>
            <QrScanButton onDetect={handleScan} disabled={checkinBusy} />
          </form>
          {checkinFeedback ? (
            checkinFeedback.kind === "ok" ? (
              <p
                role="status"
                style={{
                  marginTop: "var(--space-3)",
                  color: "#5ee08b",
                  fontWeight: 600,
                }}
              >
                ✓ {checkinFeedback.guestLabel} · {checkinFeedback.pax} pax · {checkinFeedback.listName}
              </p>
            ) : (
              <p role="alert" style={{ marginTop: "var(--space-3)", color: "#f87171", fontWeight: 600 }}>
                ✕ {checkinFeedback.message}
              </p>
            )
          ) : null}
        </section>
      ) : null}

      {/* Liste della serata */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-3)",
          marginBottom: "var(--space-3)",
          flexWrap: "wrap",
        }}
      >
        <h2 className={styles.cardTitle} style={{ fontSize: "1.05rem", margin: 0 }}>
          Liste della serata
        </h2>
        {canManage ? (
          <button type="button" className={styles.btnPrimary} onClick={() => setCreateOpen(true)}>
            + Nuova lista
          </button>
        ) : null}
      </div>

      {lists.length === 0 ? (
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-6)" }}>
          Nessuna lista per questa serata. Crea la prima con «+ Nuova lista».
        </p>
      ) : (
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginBottom: "var(--space-6)" }}>
          {lists.map((l) => {
            const active = l.id === selectedListId;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedListId(l.id)}
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  border: `1px solid ${active ? "var(--accent)" : "var(--line)"}`,
                  background: active
                    ? "color-mix(in srgb, var(--accent) 8%, transparent)"
                    : "var(--bg-elev)",
                  borderRadius: "var(--r-m)",
                  padding: "var(--space-3) var(--space-4)",
                  minWidth: 220,
                  color: "var(--text)",
                }}
              >
                <div style={{ fontWeight: 700 }}>{l.name}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                  {VISIBILITY_LABELS[l.visibility]}
                </div>
                <div style={{ fontSize: 13, marginTop: "var(--space-2)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                  <span>{l.counts.requested} da approvare</span>
                  <span>{l.counts.approved} approvate</span>
                  <span>{l.counts.checkedIn} entrati</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Entries della lista selezionata */}
      {selectedList ? (
        <section>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "var(--space-3)",
              marginBottom: "var(--space-3)",
              flexWrap: "wrap",
            }}
          >
            <h3 className={styles.cardTitle} style={{ fontSize: "1rem", margin: 0 }}>
              Iscrizioni — {selectedList.name}
            </h3>
            <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filtro stato iscrizioni"
                style={{
                  background: "var(--bg-elev)",
                  color: "var(--text)",
                  border: "1px solid var(--line)",
                  borderRadius: "var(--r-s)",
                  padding: "var(--space-2) var(--space-3)",
                  fontSize: 13,
                }}
              >
                <option value="ALL">Tutte</option>
                <option value="REQUESTED">Da approvare</option>
                <option value="APPROVED">Approvate</option>
                <option value="CHECKED_IN">Entrati</option>
                <option value="REJECTED">Rifiutate</option>
              </select>
              {canManage ? (
                <button type="button" className={styles.btnSecondary} onClick={() => setGuestOpen(true)}>
                  + Aggiungi ospite
                </button>
              ) : null}
            </div>
          </div>

          {error ? (
            <p role="alert" style={{ color: "#f87171", marginBottom: "var(--space-3)" }}>
              {error}
            </p>
          ) : null}

          {entriesLoading ? (
            <p className={styles.pageDesc}>Caricamento…</p>
          ) : visibleEntries.length === 0 ? (
            <p className={styles.pageDesc}>Nessuna iscrizione per i filtri selezionati.</p>
          ) : (
            <div style={{ border: "1px solid var(--line)", borderRadius: "var(--r-m)", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ background: "var(--bg-elev)", textAlign: "left" }}>
                    <th style={{ ...cellStyle, fontWeight: 600 }}>Stato</th>
                    <th style={{ ...cellStyle, fontWeight: 600 }}>Nome</th>
                    <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Pax</th>
                    <th style={{ ...cellStyle, fontWeight: 600 }}>Codice</th>
                    <th style={{ ...cellStyle, fontWeight: 600 }}>Richiesta</th>
                    {canManage ? <th style={{ ...cellStyle, fontWeight: 600, textAlign: "right" }}>Azioni</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {visibleEntries.map((en) => (
                    <tr key={en.id} style={{ borderTop: "1px solid var(--line)" }}>
                      <td style={cellStyle}>
                        <EntryStatusBadge status={en.status} />
                      </td>
                      <td style={cellStyle}>
                        {en.guestLabel}
                        {en.isGuest ? (
                          <span style={{ color: "var(--muted)", fontSize: 12 }}> · ospite</span>
                        ) : null}
                      </td>
                      <td style={{ ...cellStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {en.pax}
                      </td>
                      <td style={{ ...cellStyle, fontVariantNumeric: "tabular-nums", letterSpacing: "0.08em" }}>
                        {en.checkinCode ?? "—"}
                      </td>
                      <td style={{ ...cellStyle, color: "var(--muted)" }}>
                        {new Date(en.createdAt).toLocaleString("it-IT")}
                      </td>
                      {canManage ? (
                        <td style={{ ...cellStyle, textAlign: "right" }}>
                          <span style={{ display: "inline-flex", gap: "var(--space-2)" }}>
                            {en.status === "REQUESTED" ? (
                              <>
                                <button
                                  type="button"
                                  className={styles.btnPrimary}
                                  disabled={busyEntryId === en.id}
                                  onClick={() => void entryAction(en.id, "approve")}
                                >
                                  Approva
                                </button>
                                <button
                                  type="button"
                                  className={styles.btnSecondary}
                                  disabled={busyEntryId === en.id}
                                  onClick={() => void entryAction(en.id, "reject")}
                                >
                                  Rifiuta
                                </button>
                              </>
                            ) : null}
                            {en.status === "APPROVED" && serataIsOpen ? (
                              <button
                                type="button"
                                className={styles.btnSecondary}
                                disabled={busyEntryId === en.id}
                                onClick={() => void entryAction(en.id, "checkin")}
                              >
                                Check-in
                              </button>
                            ) : null}
                          </span>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {createOpen && selectedEventId ? (
        <CreateListModal
          clubSlug={clubSlug}
          eventId={selectedEventId}
          onClose={() => setCreateOpen(false)}
          onCreated={async (newListId) => {
            setCreateOpen(false);
            await refreshLists();
            setSelectedListId(newListId);
          }}
        />
      ) : null}

      {guestOpen && selectedListId ? (
        <AddGuestModal
          clubSlug={clubSlug}
          listId={selectedListId}
          onClose={() => setGuestOpen(false)}
          onAdded={async () => {
            setGuestOpen(false);
            await Promise.all([refreshEntries(), refreshLists()]);
          }}
        />
      ) : null}
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        background: "color-mix(in srgb, black 55%, transparent)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 60,
        padding: "var(--space-4)",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--bg)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-m)",
          width: "min(440px, 100%)",
          padding: "var(--space-5)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className={styles.cardTitle} style={{ marginTop: 0, marginBottom: "var(--space-4)" }}>
          {title}
        </h3>
        {children}
      </div>
    </div>
  );
}

const fieldStyle = {
  width: "100%",
  background: "var(--bg-elev)",
  color: "var(--text)",
  border: "1px solid var(--line)",
  borderRadius: "var(--r-s)",
  padding: "var(--space-2) var(--space-3)",
  fontSize: 14,
} as const;

function CreateListModal({
  clubSlug,
  eventId,
  onClose,
  onCreated,
}: {
  clubSlug: string;
  eventId: string;
  onClose: () => void;
  onCreated: (listId: string) => void;
}) {
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<"PUBLIC" | "LINK_ONLY" | "STAFF_ONLY">("PUBLIC");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/pr-lists`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ eventId, name, visibility }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.data?.listId) {
        onCreated(json.data.listId as string);
      } else {
        setError(json?.error?.message ?? "Creazione fallita");
      }
    } catch {
      setError("Errore di rete");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell title="Nuova lista" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <label className={styles.pageDesc} style={{ display: "block", marginBottom: "var(--space-1)" }}>
          Nome lista
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="Es. Lista Marco"
          style={{ ...fieldStyle, marginBottom: "var(--space-3)" }}
          autoFocus
        />
        <label className={styles.pageDesc} style={{ display: "block", marginBottom: "var(--space-1)" }}>
          Visibilità
        </label>
        <select
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as typeof visibility)}
          style={{ ...fieldStyle, marginBottom: "var(--space-4)" }}
        >
          <option value="PUBLIC">Pubblica — visibile ai clienti</option>
          <option value="LINK_ONLY">Solo link — non elencata</option>
          <option value="STAFF_ONLY">Solo staff — niente iscrizioni dai clienti</option>
        </select>
        {error ? (
          <p role="alert" style={{ color: "#f87171", marginBottom: "var(--space-3)" }}>
            {error}
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
          <button type="button" className={styles.btnSecondary} onClick={onClose}>
            Annulla
          </button>
          <button type="submit" className={styles.btnPrimary} disabled={busy || name.trim().length === 0}>
            {busy ? "Creazione…" : "Crea lista"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function AddGuestModal({
  clubSlug,
  listId,
  onClose,
  onAdded,
}: {
  clubSlug: string;
  listId: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [guestName, setGuestName] = useState("");
  const [pax, setPax] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const paxNum = Number.parseInt(pax, 10);
    if (!Number.isInteger(paxNum) || paxNum < 1) {
      setError("Pax deve essere un intero ≥ 1");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/pr-lists/${listId}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ guestName, pax: paxNum }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        onAdded();
      } else {
        setError(json?.error?.message ?? "Inserimento fallito");
      }
    } catch {
      setError("Errore di rete");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell title="Aggiungi ospite" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <label className={styles.pageDesc} style={{ display: "block", marginBottom: "var(--space-1)" }}>
          Nome ospite
        </label>
        <input
          value={guestName}
          onChange={(e) => setGuestName(e.target.value)}
          maxLength={120}
          placeholder="Nome e cognome"
          style={{ ...fieldStyle, marginBottom: "var(--space-3)" }}
          autoFocus
        />
        <label className={styles.pageDesc} style={{ display: "block", marginBottom: "var(--space-1)" }}>
          Pax
        </label>
        <input
          value={pax}
          onChange={(e) => setPax(e.target.value.replace(/[^0-9]/g, ""))}
          inputMode="numeric"
          style={{ ...fieldStyle, marginBottom: "var(--space-4)", maxWidth: 120 }}
        />
        <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
          L&apos;ospite nasce già approvato, con codice ingresso pronto.
        </p>
        {error ? (
          <p role="alert" style={{ color: "#f87171", marginBottom: "var(--space-3)" }}>
            {error}
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)" }}>
          <button type="button" className={styles.btnSecondary} onClick={onClose}>
            Annulla
          </button>
          <button
            type="submit"
            className={styles.btnPrimary}
            disabled={busy || guestName.trim().length === 0}
          >
            {busy ? "Aggiunta…" : "Aggiungi"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
