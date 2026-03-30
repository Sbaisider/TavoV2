"use client";

import React, { useEffect, useState } from "react";
import type { LiveRow } from "@/lib/live-row";
import type { EventExtraTable } from "@/db/schema";

export type { LiveRow };

type Props = {
  clubSlug: string;
  eventId: string;
  live: LiveRow;
  /** Per tavoli extra: riga DB per salvare overlay mappa serata (non la piantina sede). */
  extraTableForMap?: EventExtraTable | null;
  onExtraMapChanged?: () => void;
  onClose: () => void;
  onSaved: (row: LiveRow) => void;
};

function strOrEmpty(v: number | null | undefined): string {
  if (v == null) return "";
  return String(v);
}

export function LiveTableEditPanel({
  clubSlug,
  eventId,
  live,
  extraTableForMap,
  onExtraMapChanged,
  onClose,
  onSaved,
}: Props) {
  const [liveStatus, setLiveStatus] = useState<"FREE" | "RESERVED" | "ACTIVE">(live.liveStatus);
  const [peopleCount, setPeopleCount] = useState(String(live.peopleCount));
  const [payersCount, setPayersCount] = useState(String(live.payersCount));
  const [paymentSummary, setPaymentSummary] = useState(live.paymentSummary ?? "");
  const [prName, setPrName] = useState(live.prName ?? "");
  const [notes, setNotes] = useState(live.notes ?? "");
  const [guestName, setGuestName] = useState(live.guestName ?? "");
  const [mapX, setMapX] = useState("");
  const [mapY, setMapY] = useState("");
  const [mapW, setMapW] = useState("");
  const [mapH, setMapH] = useState("");
  const [mapRot, setMapRot] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLiveStatus(live.liveStatus);
    setPeopleCount(String(live.peopleCount));
    setPayersCount(String(live.payersCount));
    setPaymentSummary(live.paymentSummary ?? "");
    setPrName(live.prName ?? "");
    setNotes(live.notes ?? "");
    setGuestName(live.guestName ?? "");
  }, [live]);

  useEffect(() => {
    if (!extraTableForMap) {
      setMapX("");
      setMapY("");
      setMapW("");
      setMapH("");
      setMapRot("");
      return;
    }
    setMapX(strOrEmpty(extraTableForMap.mapCanvasX));
    setMapY(strOrEmpty(extraTableForMap.mapCanvasY));
    setMapW(strOrEmpty(extraTableForMap.mapCanvasW));
    setMapH(strOrEmpty(extraTableForMap.mapCanvasH));
    setMapRot(strOrEmpty(extraTableForMap.mapCanvasRotation ?? 0));
  }, [extraTableForMap]);

  const patchUrl =
    live.kind === "venue" && live.venueTableId
      ? `/api/club/${encodeURIComponent(clubSlug)}/live-tables/${encodeURIComponent(live.venueTableId)}`
      : live.kind === "extra" && live.eventExtraTableId
        ? `/api/club/${encodeURIComponent(clubSlug)}/live-tables/extra/${encodeURIComponent(live.eventExtraTableId)}`
        : null;

  const parseOptInt = (s: string): number | null => {
    const t = s.trim();
    if (t === "") return null;
    const n = parseInt(t, 10);
    return Number.isFinite(n) ? n : null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patchUrl) {
      setError("Dati tavolo non validi");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(patchUrl, {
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
          guestName: guestName.trim() || null,
        }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!data?.ok || !data?.data) {
        const err = data?.error;
        setError(
          typeof err === "object" && err?.message
            ? err.message
            : typeof err === "string"
              ? err
              : "Errore salvataggio"
        );
        return;
      }

      if (live.kind === "extra" && live.eventExtraTableId && extraTableForMap) {
        const mx = parseOptInt(mapX);
        const my = parseOptInt(mapY);
        let mw = parseOptInt(mapW);
        let mh = parseOptInt(mapH);
        const mrot = parseOptInt(mapRot);
        const mapBody: Record<string, number | null> =
          mx != null && my != null
            ? {
                mapCanvasX: mx,
                mapCanvasY: my,
                mapCanvasW: mw ?? 48,
                mapCanvasH: mh ?? 36,
                mapCanvasRotation: mrot ?? 0,
              }
            : {
                mapCanvasX: null,
                mapCanvasY: null,
                mapCanvasW: null,
                mapCanvasH: null,
                mapCanvasRotation: null,
              };
        const res2 = await fetch(
          `/api/club/${encodeURIComponent(clubSlug)}/event-extra-tables/${encodeURIComponent(live.eventExtraTableId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(mapBody),
            credentials: "same-origin",
          }
        );
        if (!res2.ok) {
          setError("Stato live salvato; aggiornamento posizione mappa non riuscito.");
          onSaved(data.data);
          return;
        }
        onExtraMapChanged?.();
      }

      onSaved(data.data);
    } finally {
      setSaving(false);
    }
  };

  const title =
    live.kind === "extra" ? `Tavolo extra · ${live.displayCode}` : `Tavolo ${live.displayCode}`;

  return (
    <div
      className="card"
      style={{
        padding: "var(--space-4)",
        maxWidth: 400,
      }}
    >
      <h3 id="live-table-edit-heading" style={{ marginBottom: "var(--space-3)", fontSize: "1rem" }}>
        {title}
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
            Nome prenotazione / ospite
          </label>
          <input
            type="text"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Salvato su stato live (event_table_live.guest_name)"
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

        {live.kind === "extra" && extraTableForMap && (
          <div
            style={{
              paddingTop: "var(--space-2)",
              borderTop: "1px solid var(--line)",
            }}
          >
            <p className="small" style={{ marginBottom: "var(--space-2)", color: "var(--muted)" }}>
              Posizione su mappa serata (px canvas piantina; non modifica la piantina standard). Lascia vuoto per
              togliere dall’overlay. Trascina il riquadro tratteggiato sulla mappa per spostare.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-2)" }}>
              <div>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  X
                </label>
                <input
                  value={mapX}
                  onChange={(e) => setMapX(e.target.value)}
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
                  Y
                </label>
                <input
                  value={mapY}
                  onChange={(e) => setMapY(e.target.value)}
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
                  Larghezza
                </label>
                <input
                  value={mapW}
                  onChange={(e) => setMapW(e.target.value)}
                  placeholder="48"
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
                  Altezza
                </label>
                <input
                  value={mapH}
                  onChange={(e) => setMapH(e.target.value)}
                  placeholder="36"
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
              <div style={{ gridColumn: "1 / -1" }}>
                <label className="small" style={{ display: "block", marginBottom: 4, color: "var(--muted)" }}>
                  Rotazione (gradi)
                </label>
                <input
                  value={mapRot}
                  onChange={(e) => setMapRot(e.target.value)}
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
          </div>
        )}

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
