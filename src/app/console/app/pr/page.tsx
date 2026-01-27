// src/app/console/app/pr/page.tsx
/*
Pagina PR Module:
- Se PR user: mostra eventi futuri con stato liste + creazione rapida inviti
- Se venue manager: mostra statistiche aggregate PR su tutti gli eventi
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PRList, PRInvite } from "@/lib/eventOptions";
import { generateInviteCode } from "@/lib/eventOptions";

type EventWithPR = {
  id: string;
  name: string;
  startAt: string | null;
  endAt: string | null;
  prPolicy: any;
  lists: Array<PRList & { stats: any }>;
};

type Viewer = {
  isPR: boolean;
  isAdmin: boolean;
  userId: string;
};

type PRStats = {
  summary: {
    totalEventsWithPR: number;
    totalLists: number;
    totalPax: number;
    totalConfirmedPax: number;
    totalCheckedInPax: number;
    totalNoShowPax: number;
    totalInvites: number;
    globalNoShowRate: number;
  };
  events: Array<{
    eventId: string;
    eventName: string;
    startAt: string | null;
    listsCount: number;
    totalPax: number;
    confirmedPax: number;
    checkedInPax: number;
    noShowPax: number;
    noShowRate: number;
  }>;
};

export default function PRModulePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [events, setEvents] = useState<EventWithPR[]>([]);
  const [stats, setStats] = useState<PRStats | null>(null);
  const [creatingInvite, setCreatingInvite] = useState<{ eventId: string; listId: string } | null>(null);
  const [newInvite, setNewInvite] = useState<{ name: string; pax: number; note: string }>({
    name: "",
    pax: 1,
    note: "",
  });

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setLoading(true);
      setError(null);

      // Carica eventi PR (per PR users) o statistiche (per admin)
      const res = await fetch("/api/console/pr/events", { cache: "no-store" });
      const json = await res.json();

      if (!res.ok || json.ok === false) {
        // Se non è PR, prova a caricare le statistiche (per admin)
        if (json.error?.code === "FORBIDDEN") {
          await loadStats();
          return;
        }
        setError(json.error?.message || "Errore nel caricamento");
        return;
      }

      setEvents(json.data?.events || []);
      setViewer(json.data?.viewer || null);

      // Se è admin, carica anche le statistiche
      if (json.data?.viewer?.isAdmin) {
        await loadStats();
      }
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  async function loadStats() {
    try {
      const res = await fetch("/api/console/pr/stats", { cache: "no-store" });
      const json = await res.json();

      if (res.ok && json.ok) {
        setStats(json.data || null);
      }
    } catch (e) {
      // Ignora errori di statistiche
      console.error("Errore nel caricamento delle statistiche:", e);
    }
  }

  async function createInvite(eventId: string, listId: string) {
    if (!newInvite.name.trim() || newInvite.pax < 1) {
      setError("Nome e numero persone richiesti");
      return;
    }

    setCreatingInvite({ eventId, listId });
    setError(null);

    try {
      const res = await fetch(`/api/console/events/${eventId}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PR_INVITE_UPSERT",
          payload: {
            listId,
            invite: {
              name: newInvite.name.trim(),
              pax: newInvite.pax,
              status: "PENDING",
              note: newInvite.note.trim() || null,
              code: generateInviteCode(),
            },
          },
        }),
      });

      const json = await res.json();

      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante la creazione dell'invito");
        return;
      }

      setNewInvite({ name: "", pax: 1, note: "" });
      setCreatingInvite(null);
      await loadData();
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setCreatingInvite(null);
    }
  }

  function formatDate(dateStr: string | null): string {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      return d.toLocaleString("it-IT", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateStr;
    }
  }

  if (loading) {
    return (
      <div className="stack-lg">
        <p className="helper">Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      {/* Header */}
      <header className="stack-sm">
        <Link href="/console/app" className="btn" style={{ textDecoration: "none", width: "fit-content" }}>
          ← Dashboard
        </Link>
        <h1 className="h1" style={{ margin: 0 }}>Liste PR</h1>
        <p className="lead" style={{ maxWidth: 720 }}>
          {viewer?.isPR && !viewer?.isAdmin
            ? "Gestisci le tue liste PR per gli eventi futuri e crea inviti rapidamente."
            : "Panoramica delle performance PR su tutti gli eventi del locale."}
        </p>
      </header>

      {/* Error */}
      {error && (
        <div className="card" style={{ backgroundColor: "var(--bg-elev)", border: "1px solid var(--line)" }}>
          <div className="card-body">
            <div className="alert alert-danger" style={{ margin: 0 }}>
              {error}
            </div>
          </div>
        </div>
      )}

      {/* PR User View */}
      {viewer?.isPR && (
        <div className="stack-md">
          {events.length === 0 ? (
            <div className="card panel">
              <div className="card-body">
                <p className="helper" style={{ margin: 0 }}>
                  Nessun evento futuro con liste PR disponibile.
                </p>
              </div>
            </div>
          ) : (
            events.map((event) => (
              <div key={event.id} className="card panel">
                <div className="card-body stack-md">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                    <div className="stack-xs">
                      <h2 className="h3" style={{ margin: 0 }}>{event.name}</h2>
                      <p className="helper" style={{ margin: 0 }}>
                        {formatDate(event.startAt)}
                        {event.endAt && ` - ${formatDate(event.endAt)}`}
                      </p>
                    </div>
                    <Link
                      href={`/console/app/events/${event.id}?tab=prLists`}
                      className="btn"
                      style={{ textDecoration: "none" }}
                    >
                      Gestisci liste →
                    </Link>
                  </div>

                  {/* Liste PR dell'utente */}
                  {event.lists.length === 0 ? (
                    <p className="helper">Nessuna lista PR creata per questo evento.</p>
                  ) : (
                    <div className="stack-sm">
                      {event.lists.map((list) => (
                        <div key={list.id} className="card glass">
                          <div className="card-body stack-sm">
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                              <div className="stack-xs" style={{ flex: 1 }}>
                                <h3 className="h5" style={{ margin: 0 }}>{list.name}</h3>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                                  <span className="badge" style={{ fontSize: 11 }}>
                                    {list.stats.totalPax} PAX
                                  </span>
                                  <span className="badge" style={{ fontSize: 11 }}>
                                    {list.stats.totalInvites} inviti
                                  </span>
                                  {list.stats.remainingCap !== null && (
                                    <span className="badge" style={{ fontSize: 11 }}>
                                      {list.stats.remainingCap} disponibili
                                    </span>
                                  )}
                                  <span
                                    className="badge"
                                    style={{
                                      fontSize: 11,
                                      backgroundColor: list.status === "OPEN" ? "var(--accent)" : "var(--bg-elev)",
                                    }}
                                  >
                                    {list.status === "OPEN" ? "Aperta" : "Chiusa"}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Form creazione rapida invito */}
                            <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 12 }}>
                              <div className="card-body stack-sm">
                                <h4 className="h6" style={{ margin: 0 }}>Nuovo invito</h4>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 100px 1fr", gap: 8 }}>
                                  <input
                                    type="text"
                                    placeholder="Nome invito"
                                    value={newInvite.name}
                                    onChange={(e) => setNewInvite({ ...newInvite, name: e.target.value })}
                                    className="input"
                                    disabled={creatingInvite?.listId === list.id}
                                  />
                                  <input
                                    type="number"
                                    min="1"
                                    placeholder="PAX"
                                    value={newInvite.pax}
                                    onChange={(e) => setNewInvite({ ...newInvite, pax: parseInt(e.target.value) || 1 })}
                                    className="input"
                                    disabled={creatingInvite?.listId === list.id}
                                  />
                                  <div style={{ display: "flex", gap: 8 }}>
                                    <input
                                      type="text"
                                      placeholder="Note (opzionale)"
                                      value={newInvite.note}
                                      onChange={(e) => setNewInvite({ ...newInvite, note: e.target.value })}
                                      className="input"
                                      disabled={creatingInvite?.listId === list.id}
                                    />
                                    <button
                                      className="btn btn-primary"
                                      onClick={() => createInvite(event.id, list.id)}
                                      disabled={
                                        creatingInvite?.listId === list.id ||
                                        !newInvite.name.trim() ||
                                        newInvite.pax < 1 ||
                                        list.status === "CLOSED"
                                      }
                                    >
                                      {creatingInvite?.listId === list.id ? "..." : "+"}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Venue Manager View - Statistiche aggregate */}
      {viewer?.isAdmin && stats && (
        <div className="stack-md">
          {/* Summary Card */}
          <div className="card panel">
            <div className="card-body stack-md">
              <h2 className="h3" style={{ margin: 0 }}>Riepilogo PR</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
                <div className="stack-xs">
                  <p className="label">Eventi con PR</p>
                  <p className="h4" style={{ margin: 0 }}>{stats.summary.totalEventsWithPR}</p>
                </div>
                <div className="stack-xs">
                  <p className="label">Liste totali</p>
                  <p className="h4" style={{ margin: 0 }}>{stats.summary.totalLists}</p>
                </div>
                <div className="stack-xs">
                  <p className="label">PAX totali</p>
                  <p className="h4" style={{ margin: 0 }}>{stats.summary.totalPax}</p>
                </div>
                <div className="stack-xs">
                  <p className="label">Confermati</p>
                  <p className="h4" style={{ margin: 0 }}>{stats.summary.totalConfirmedPax}</p>
                </div>
                <div className="stack-xs">
                  <p className="label">Check-in</p>
                  <p className="h4" style={{ margin: 0 }}>{stats.summary.totalCheckedInPax}</p>
                </div>
                <div className="stack-xs">
                  <p className="label">No-show</p>
                  <p className="h4" style={{ margin: 0, color: "var(--danger, #ff4444)" }}>
                    {stats.summary.totalNoShowPax}
                  </p>
                </div>
                <div className="stack-xs">
                  <p className="label">Tasso no-show</p>
                  <p className="h4" style={{ margin: 0, color: stats.summary.globalNoShowRate > 20 ? "var(--danger, #ff4444)" : "inherit" }}>
                    {stats.summary.globalNoShowRate.toFixed(1)}%
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Eventi dettagliati */}
          {stats.events.length === 0 ? (
            <div className="card panel">
              <div className="card-body">
                <p className="helper" style={{ margin: 0 }}>Nessun evento con PR trovato.</p>
              </div>
            </div>
          ) : (
            <div className="stack-sm">
              <h2 className="h3">Eventi</h2>
              {stats.events.map((eventStat) => (
                <div key={eventStat.eventId} className="card glass">
                  <div className="card-body">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                      <div className="stack-xs" style={{ flex: 1 }}>
                        <h3 className="h5" style={{ margin: 0 }}>{eventStat.eventName}</h3>
                        <p className="helper" style={{ margin: 0 }}>{formatDate(eventStat.startAt)}</p>
                      </div>
                      <Link
                        href={`/console/app/events/${eventStat.eventId}?tab=prLists`}
                        className="btn"
                        style={{ textDecoration: "none" }}
                      >
                        Dettagli →
                      </Link>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12, marginTop: 16 }}>
                      <div className="stack-xs">
                        <p className="label" style={{ fontSize: 11 }}>Liste</p>
                        <p style={{ margin: 0, fontWeight: 600 }}>{eventStat.listsCount}</p>
                      </div>
                      <div className="stack-xs">
                        <p className="label" style={{ fontSize: 11 }}>PAX</p>
                        <p style={{ margin: 0, fontWeight: 600 }}>{eventStat.totalPax}</p>
                      </div>
                      <div className="stack-xs">
                        <p className="label" style={{ fontSize: 11 }}>Confermati</p>
                        <p style={{ margin: 0, fontWeight: 600 }}>{eventStat.confirmedPax}</p>
                      </div>
                      <div className="stack-xs">
                        <p className="label" style={{ fontSize: 11 }}>Check-in</p>
                        <p style={{ margin: 0, fontWeight: 600 }}>{eventStat.checkedInPax}</p>
                      </div>
                      <div className="stack-xs">
                        <p className="label" style={{ fontSize: 11 }}>No-show</p>
                        <p style={{ margin: 0, fontWeight: 600, color: "var(--danger, #ff4444)" }}>
                          {eventStat.noShowPax}
                        </p>
                      </div>
                      <div className="stack-xs">
                        <p className="label" style={{ fontSize: 11 }}>No-show rate</p>
                        <p
                          style={{
                            margin: 0,
                            fontWeight: 600,
                            color: eventStat.noShowRate > 20 ? "var(--danger, #ff4444)" : "inherit",
                          }}
                        >
                          {eventStat.noShowRate.toFixed(1)}%
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
