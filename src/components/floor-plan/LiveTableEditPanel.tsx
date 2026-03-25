"use client";

import React, { useState } from "react";

export type LiveRow = {
  id: string;
  venueTableId: string;
  liveStatus: "FREE" | "RESERVED" | "ACTIVE";
  peopleCount: number;
  payersCount: number;
  paymentSummary: string | null;
  prName: string | null;
  notes: string | null;
};

type Props = {
  clubSlug: string;
  eventId: string;
  venueTableId: string;
  tableCode: string;
  live: LiveRow;
  onClose: () => void;
  onSaved: (row: LiveRow) => void;
};

export function LiveTableEditPanel({
  clubSlug,
  eventId,
  venueTableId,
  tableCode,
  live,
  onClose,
  onSaved,
}: Props) {
  const [liveStatus, setLiveStatus] = useState<"FREE" | "RESERVED" | "ACTIVE">(live.liveStatus);
  const [peopleCount, setPeopleCount] = useState(String(live.peopleCount));
  const [payersCount, setPayersCount] = useState(String(live.payersCount));
  const [paymentSummary, setPaymentSummary] = useState(live.paymentSummary ?? "");
  const [prName, setPrName] = useState(live.prName ?? "");
  const [notes, setNotes] = useState(live.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(
        `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(venueTableId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId,
            liveStatus,
            peopleCount: peopleCount.trim() === "" ? 0 : Math.max(0, parseInt(peopleCount, 10) || 0),
            payersCount: payersCount.trim() === "" ? 0 : Math.max(0, parseInt(payersCount, 10) || 0),
            paymentSummary: paymentSummary.trim() || null,
            prName: prName.trim() || null,
            notes: notes.trim() || null,
          }),
          credentials: "same-origin",
        }
      );
      const data = await res.json();
      if (data?.ok && data?.data) {
        onSaved(data.data);
        return;
      }
      const err = data?.error;
      setError(
        typeof err === "object" && err?.message
          ? err.message
          : typeof err === "string"
            ? err
            : "Errore salvataggio"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="card"
      style={{
        padding: "var(--space-4)",
        maxWidth: 360,
      }}
    >
      <h3 style={{ marginBottom: "var(--space-3)", fontSize: "1rem" }}>
        Tavolo {tableCode}
      </h3>
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Stato
          </label>
          <select
            value={liveStatus}
            onChange={(e) => setLiveStatus(e.target.value as "FREE" | "RESERVED" | "ACTIVE")}
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          >
            <option value="FREE">Libero</option>
            <option value="RESERVED">Prenotato</option>
            <option value="ACTIVE">Occupato</option>
          </select>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
          <div>
            <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
              Persone
            </label>
            <input
              type="number"
              min={0}
              value={peopleCount}
              onChange={(e) => setPeopleCount(e.target.value)}
              style={{
                width: "100%",
                padding: "var(--space-2) var(--space-3)",
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: "var(--bg-elev)",
                color: "var(--text)",
              }}
            />
          </div>
          <div>
            <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
              Paganti
            </label>
            <input
              type="number"
              min={0}
              value={payersCount}
              onChange={(e) => setPayersCount(e.target.value)}
              style={{
                width: "100%",
                padding: "var(--space-2) var(--space-3)",
                borderRadius: 999,
                border: "1px solid var(--line)",
                background: "var(--bg-elev)",
                color: "var(--text)",
              }}
            />
          </div>
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Riepilogo pagamento
          </label>
          <input
            type="text"
            value={paymentSummary}
            onChange={(e) => setPaymentSummary(e.target.value)}
            placeholder="es. contanti, carta, misto"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Nome PR
          </label>
          <input
            type="text"
            value={prName}
            onChange={(e) => setPrName(e.target.value)}
            placeholder="Nome PR"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        <div>
          <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
            Note
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note"
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3)",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--bg-elev)",
              color: "var(--text)",
            }}
          />
        </div>
        {error && (
          <p style={{ color: "var(--danger, #e74c3c)", fontSize: 14 }}>{error}</p>
        )}
        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
          <button type="button" className="btn small" onClick={onClose}>
            Chiudi
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {saving ? "Salvataggio…" : "Salva"}
          </button>
        </div>
      </form>
    </div>
  );
}
