// src/app/console/app/events/[id]/page.tsx
/*
Pagina dettaglio evento con tabs: Dettagli, Biglietti & Prezzi, Liste PR
*/
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import type { EventPrOptions, PRList as EventPRList, PRInvite, PRAffiliate } from "@/lib/eventOptions";
import { defaultPrOptions } from "@/lib/eventOptions";
import type { TicketType, TicketChannels } from "@/lib/ticketTypes";
import { defaultTicketChannels, normalizeTicketTypes } from "@/lib/ticketTypes";

type Event = {
  id: string;
  name: string;
  status: string;
  date: string | null;
  startAt: string | null;
  endAt: string | null;
  notes: string | null;
  description: string | null;
  eventType: string | null;
  coverImage: string | null;
  options: any;
};

type Viewer = {
  isOwner: boolean;
  isAdmin: boolean;
  isManager: boolean;
  isPR: boolean;
  isStaff: boolean;
};

type Ticket = TicketType;

type Tab = "details" | "tickets" | "prLists";

type Permissions = {
  canEditTickets: boolean;
  canEditPRLists: boolean;
  canViewPRLists: boolean;
  canConfigurePRSystem: boolean;
  isAdmin: boolean;
  isPR: boolean;
  isStaff: boolean;
  roles: string[];
  userId?: string; // ID utente per filtraggio liste PR
};

export default function EventDetailPage() {
  const params = useParams();
  const router = useRouter();
  const eventId = params.id as string;

  const [event, setEvent] = useState<Event | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("details");
  const [permissions, setPermissions] = useState<Permissions | null>(null);
  
  // PR state
  const [prOptions, setPrOptions] = useState<EventPrOptions | null>(null);
  const [myList, setMyList] = useState<EventPRList | null>(null);
  const [newAffiliateUserId, setNewAffiliateUserId] = useState("");
  const [newInvite, setNewInvite] = useState<Partial<PRInvite>>({
    name: "",
    pax: 1,
    note: null,
  });

  // Biglietti state
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [newTicket, setNewTicket] = useState<Partial<Ticket>>({
    name: "",
    priceCents: 0,
    currency: "EUR",
    quantityTotal: 100,
    quantitySold: 0,
    saleStartAt: null,
    saleEndAt: null,
    maxPerUser: null,
    status: "active",
    channels: defaultTicketChannels(),
  });

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (eventId) {
      loadEvent();
      loadPermissions();
    }
  }, [eventId]);

  useEffect(() => {
    if (event?.options) {
      // Normalizza ticket types aggiungendo canali default se mancanti
      const rawTickets = event.options.tickets || [];
      const normalizedTickets = normalizeTicketTypes(rawTickets);
      setTickets(normalizedTickets);

      // Log dev-only
      if (process.env.NODE_ENV === "development") {
        console.debug("[EVENT-DETAIL] Evento caricato:", {
          eventId: event.id,
          ticketsCount: normalizedTickets.length,
          prListsCount: event.options.pr?.lists?.length || 0,
          firstTicket: normalizedTickets[0] ? {
            id: normalizedTickets[0].id,
            name: normalizedTickets[0].name,
            priceCents: normalizedTickets[0].priceCents,
          } : null,
        });
      }

      // Estrai PR options
      if (event.options.pr) {
        setPrOptions(event.options.pr);
        // Trova la lista del PR corrente se esiste
        if (permissions?.userId && event.options.pr.lists) {
          const myListFound = event.options.pr.lists.find(
            (list: EventPRList) => list.ownerUserId === permissions.userId
          );
          setMyList(myListFound || null);
        }
      }
    }
  }, [event, permissions]);

  async function loadEvent() {
    try {
      setLoading(true);
      setError(null);

      const res = await fetch(`/api/console/events/${eventId}`, { cache: "no-store" });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error?.message || `Errore HTTP ${res.status}`);
        return;
      }

      if (json.ok === false) {
        setError(json.error?.message || "Errore nel caricamento dell'evento");
        return;
      }

      setEvent(json.data?.event || null);
      setViewer(json.data?.viewer || null);
      // Estrai options.pr se presente, altrimenti usa default
      if (json.data?.event?.options?.pr) {
        setPrOptions(json.data.event.options.pr);
      } else {
        setPrOptions(defaultPrOptions());
      }
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  async function loadPermissions() {
    try {
      const res = await fetch(`/api/console/events/${eventId}/permissions`, { cache: "no-store" });
      const json = await res.json();

      if (res.ok && json.ok) {
        setPermissions(json.data?.permissions || null);
      }
    } catch (e) {
      // Ignora errori di permessi, user può comunque vedere la pagina
      console.error("Errore nel caricamento dei permessi:", e);
    }
  }

  async function saveOptions() {
    if (!event) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      // Payload: { tickets: [...] } - formato compatibile con la route
      const payload: { tickets?: Ticket[] } = {};
      if (tickets.length > 0) {
        payload.tickets = tickets;
      }

      const res = await fetch(`/api/console/events/${eventId}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (!res.ok) {
        // Gestione errori UI con status e messaggio
        const errorMessage = json.error?.message || `Errore HTTP ${res.status}`;
        setError(`Errore ${res.status}: ${errorMessage}`);
        return;
      }

      if (json.ok === false) {
        const errorMessage = json.error?.message || "Errore durante il salvataggio";
        setError(`Errore: ${errorMessage}`);
        return;
      }

      // Successo
      setSuccess("Modifiche salvate con successo");
      setError(null);

      // Ricarica evento per avere dati aggiornati dal server
      await loadEvent();
    } catch (e: any) {
      setError(`Errore di rete: ${e.message || "Errore sconosciuto"}`);
    } finally {
      setSaving(false);
    }
  }

  // Biglietti handlers
  function addTicket() {
    // Validazione campi minimi
    if (!newTicket.name?.trim()) {
      setError("Nome biglietto richiesto");
      return;
    }

    if (typeof newTicket.priceCents !== "number" || newTicket.priceCents < 0) {
      setError("Prezzo non valido (deve essere un numero >= 0)");
      return;
    }

    if (typeof newTicket.quantityTotal !== "number" || newTicket.quantityTotal < 1) {
      setError("Quantità totale non valida (deve essere >= 1)");
      return;
    }

    // Crea ticket e aggiungi allo state
    const ticket: Ticket = {
      id: crypto.randomUUID(),
      name: newTicket.name.trim(),
      priceCents: newTicket.priceCents || 0,
      currency: newTicket.currency || "EUR",
      quantityTotal: newTicket.quantityTotal || 100,
      quantitySold: 0,
      saleStartAt: newTicket.saleStartAt || null,
      saleEndAt: newTicket.saleEndAt || null,
      maxPerUser: newTicket.maxPerUser || null,
      status: newTicket.status || "active",
      channels: newTicket.channels || defaultTicketChannels(),
    };

    // Aggiungi allo state - questo farà comparire il ticket nella lista UI immediatamente
    setTickets([...tickets, ticket]);
    setError(null); // Clear error se c'era

    // Reset form
    setNewTicket({
      name: "",
      priceCents: 0,
      currency: "EUR",
      quantityTotal: 100,
      quantitySold: 0,
      saleStartAt: null,
      saleEndAt: null,
      maxPerUser: null,
      status: "active",
      channels: defaultTicketChannels(),
    });
  }

  function updateTicket(id: string, updates: Partial<Ticket>) {
    setTickets(tickets.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  }

  function deleteTicket(id: string) {
    if (confirm("Eliminare questo biglietto?")) {
      setTickets(tickets.filter((t) => t.id !== id));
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

  function formatPrice(cents: number, currency: string): string {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }

  // Helper per generare codice invito corto (6-8 caratteri)
  function generateInviteCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Esclusi caratteri ambigui
    let code = "";
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  // Helper per copiare link invito negli appunti
  async function copyInviteLink(code: string) {
    const link = `${window.location.origin}/invite/${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setSuccess(`Link copiato: ${link}`);
      setTimeout(() => setSuccess(null), 3000);
    } catch (e) {
      // Fallback per browser che non supportano clipboard API
      const textArea = document.createElement("textarea");
      textArea.value = link;
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand("copy");
        setSuccess(`Link copiato: ${link}`);
        setTimeout(() => setSuccess(null), 3000);
      } catch (err) {
        setError("Impossibile copiare il link");
      }
      document.body.removeChild(textArea);
    }
  }

  // PR Settings handlers (Venue Admin/Manager/Owner)
  async function saveVenuePrSettings() {
    if (!prOptions) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/console/events/${eventId}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "VENUE_PR_SETTINGS",
          payload: {
            enabled: prOptions.enabled,
            policy: prOptions.policy,
            affiliates: prOptions.affiliates,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante il salvataggio");
        return;
      }
      await loadEvent();
      setError(null);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  // PR List handlers
  async function saveMyList() {
    if (!myList || !permissions?.userId || !myList.name?.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/console/events/${eventId}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PR_LIST_UPSERT",
          payload: {
            list: {
              id: myList.id,
              name: myList.name,
              mode: myList.mode,
              cap: myList.cap,
              closeAt: myList.closeAt,
              status: myList.status,
            },
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante il salvataggio");
        return;
      }
      await loadEvent();
      setError(null);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  // PR Invite handlers
  async function saveInvite(listId: string, invite: Partial<PRInvite>) {
    setSaving(true);
    setError(null);
    try {
      // Genera codice se mancante
      const inviteCode = invite.code || generateInviteCode();
      
      const res = await fetch(`/api/console/events/${eventId}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PR_INVITE_UPSERT",
          payload: {
            listId,
            invite: {
              id: invite.id,
              name: invite.name || "",
              pax: invite.pax || 1,
              status: invite.status || "PENDING",
              note: invite.note || null,
              code: inviteCode,
            },
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante il salvataggio");
        return;
      }
      await loadEvent();
      setNewInvite({ name: "", pax: 1, note: null });
      setError(null);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  async function deleteInvite(listId: string, inviteId: string) {
    if (!confirm("Eliminare questo invito?")) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/console/events/${eventId}/options`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PR_INVITE_DELETE",
          payload: { listId, inviteId },
        }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante l'eliminazione");
        return;
      }
      await loadEvent();
      setError(null);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="stack-lg">
        <p className="helper">Caricamento evento...</p>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="stack-lg">
        <div className="alert alert-danger">{error || "Evento non trovato"}</div>
        <Link href="/console/app/events" className="btn">
          ← Torna alla lista eventi
        </Link>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      {/* Header */}
      <header className="stack-sm">
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <Link href="/console/app/events" className="btn" style={{ textDecoration: "none" }}>
            ← Torna alla lista
          </Link>
          <h1 className="h1" style={{ margin: 0, flex: 1 }}>
            {event.name}
          </h1>
          <span
            className="badge"
            style={{
              backgroundColor:
                event.status === "published"
                  ? "var(--accent)"
                  : event.status === "scheduled"
                  ? "#ffa500"
                  : "var(--bg-elev)",
              color: event.status === "published" || event.status === "scheduled" ? "var(--bg)" : "var(--text)",
            }}
          >
            {event.status === "published" ? "Pubblicato" : event.status === "scheduled" ? "Programmato" : "Bozza"}
          </span>
        </div>
        <p className="helper" style={{ margin: 0 }}>
          {formatDate(event.startAt || event.date)}
          {event.endAt && ` - ${formatDate(event.endAt)}`}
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

      {/* Success */}
      {success && (
        <div className="card" style={{ backgroundColor: "var(--accent)", color: "var(--bg)", border: "none" }}>
          <div className="card-body">
            <p style={{ margin: 0, fontWeight: 600 }}>✓ {success}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, borderBottom: "1px solid var(--line)", marginBottom: 24 }}>
        <button
          className="btn"
          onClick={() => setActiveTab("details")}
          style={{
            borderBottom: activeTab === "details" ? "2px solid var(--accent)" : "2px solid transparent",
            borderRadius: 0,
            marginBottom: -1,
          }}
        >
          Dettagli
        </button>
        <button
          className="btn"
          onClick={() => setActiveTab("tickets")}
          style={{
            borderBottom: activeTab === "tickets" ? "2px solid var(--accent)" : "2px solid transparent",
            borderRadius: 0,
            marginBottom: -1,
          }}
        >
          Biglietti & Prezzi
        </button>
        <button
          className="btn"
          onClick={() => setActiveTab("prLists")}
          style={{
            borderBottom: activeTab === "prLists" ? "2px solid var(--accent)" : "2px solid transparent",
            borderRadius: 0,
            marginBottom: -1,
          }}
        >
          Liste PR
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === "details" && (
        <div className="stack-md">
          <div className="card panel">
            <div className="card-body stack-md">
              <h2 className="h3">Informazioni evento</h2>
              <div className="stack-sm">
                <p className="label">Nome</p>
                <p>{event.name}</p>
              </div>
              {event.description && (
                <div className="stack-sm">
                  <p className="label">Descrizione</p>
                  <p>{event.description}</p>
                </div>
              )}
              {event.eventType && (
                <div className="stack-sm">
                  <p className="label">Tipo evento</p>
                  <p>{event.eventType}</p>
                </div>
              )}
              {event.coverImage && (
                <div className="stack-sm">
                  <p className="label">Locandina</p>
                  <img src={event.coverImage} alt={event.name} style={{ maxWidth: 300, borderRadius: 8 }} />
                </div>
              )}
              {event.notes && (
                <div className="stack-sm">
                  <p className="label">Note interne</p>
                  <p>{event.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "tickets" && (
        <div className="stack-md">
          <div className="card panel">
            <div className="card-body stack-md">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <h2 className="h3" style={{ margin: 0 }}>Biglietti & Prezzi</h2>
                {permissions?.canEditTickets && (
                  <button
                    className="btn btn-primary"
                    onClick={saveOptions}
                    disabled={saving}
                  >
                    {saving ? "Salvataggio..." : "Salva modifiche"}
                  </button>
                )}
                {permissions?.isStaff && !permissions.canEditTickets && (
                  <p className="helper" style={{ margin: 0, opacity: 0.7 }}>Sola lettura</p>
                )}
              </div>

              {/* Form nuovo biglietto - Solo admin/manager */}
              {permissions?.canEditTickets && (
                <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                <div className="card-body stack-sm">
                  <h3 className="h4">Aggiungi biglietto</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div className="stack-xs">
                      <label className="label">Nome *</label>
                      <input
                        type="text"
                        value={newTicket.name || ""}
                        onChange={(e) => setNewTicket({ ...newTicket, name: e.target.value })}
                        className="input"
                        placeholder="Es: Early Bird"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Prezzo (centesimi) *</label>
                      <input
                        type="number"
                        min="0"
                        value={newTicket.priceCents || 0}
                        onChange={(e) => setNewTicket({ ...newTicket, priceCents: parseInt(e.target.value) || 0 })}
                        className="input"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Valuta</label>
                      <select
                        value={newTicket.currency || "EUR"}
                        onChange={(e) => setNewTicket({ ...newTicket, currency: e.target.value })}
                        className="input"
                      >
                        <option value="EUR">EUR</option>
                        <option value="USD">USD</option>
                      </select>
                    </div>
                    <div className="stack-xs">
                      <label className="label">Quantità totale *</label>
                      <input
                        type="number"
                        min="1"
                        value={newTicket.quantityTotal || 100}
                        onChange={(e) => setNewTicket({ ...newTicket, quantityTotal: parseInt(e.target.value) || 100 })}
                        className="input"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Max per utente</label>
                      <input
                        type="number"
                        min="1"
                        value={newTicket.maxPerUser || ""}
                        onChange={(e) => setNewTicket({ ...newTicket, maxPerUser: e.target.value ? parseInt(e.target.value) : null })}
                        className="input"
                        placeholder="Illimitato"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Status</label>
                      <select
                        value={newTicket.status || "active"}
                        onChange={(e) => setNewTicket({ ...newTicket, status: e.target.value })}
                        className="input"
                      >
                        <option value="active">Attivo</option>
                        <option value="paused">In pausa</option>
                        <option value="sold_out">Esaurito</option>
                        <option value="ended">Terminato</option>
                      </select>
                    </div>
                    <div className="stack-xs">
                      <label className="label">Inizio vendita</label>
                      <input
                        type="datetime-local"
                        value={newTicket.saleStartAt || ""}
                        onChange={(e) => setNewTicket({ ...newTicket, saleStartAt: e.target.value || null })}
                        className="input"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Fine vendita</label>
                      <input
                        type="datetime-local"
                        value={newTicket.saleEndAt || ""}
                        onChange={(e) => setNewTicket({ ...newTicket, saleEndAt: e.target.value || null })}
                        className="input"
                      />
                    </div>
                    {/* Canali di vendita */}
                    <div className="stack-xs" style={{ gridColumn: "1 / -1" }}>
                      <label className="label">Canali di vendita</label>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={newTicket.channels?.boxoffice !== false}
                            onChange={(e) =>
                              setNewTicket({
                                ...newTicket,
                                channels: {
                                  ...(newTicket.channels || defaultTicketChannels()),
                                  boxoffice: e.target.checked,
                                },
                              })
                            }
                          />
                          <span>Botteghino</span>
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={newTicket.channels?.online_qr === true}
                            onChange={(e) =>
                              setNewTicket({
                                ...newTicket,
                                channels: {
                                  ...(newTicket.channels || defaultTicketChannels()),
                                  online_qr: e.target.checked,
                                },
                              })
                            }
                          />
                          <span>Acquisto online con QR</span>
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={newTicket.channels?.presale_print === true}
                            onChange={(e) =>
                              setNewTicket({
                                ...newTicket,
                                channels: {
                                  ...(newTicket.channels || defaultTicketChannels()),
                                  presale_print: e.target.checked,
                                },
                              })
                            }
                          />
                          <span>Prevendita fisica stampabile</span>
                        </label>
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-primary"
                    onClick={addTicket}
                    disabled={!newTicket.name?.trim()}
                  >
                    + Aggiungi biglietto
                  </button>
                </div>
              </div>
              )}

              {/* Lista biglietti */}
              {tickets.length === 0 ? (
                <p className="helper" style={{ marginTop: 16 }}>Nessun biglietto configurato</p>
              ) : (
                <div className="stack-sm" style={{ marginTop: 16 }}>
                  {tickets.map((ticket) => (
                    <div key={ticket.id} className="card glass">
                      <div className="card-body">
                        {editingTicketId === ticket.id ? (
                          // Edit mode
                          <div className="stack-sm">
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                              <div className="stack-xs">
                                <label className="label">Nome *</label>
                                <input
                                  type="text"
                                  value={ticket.name}
                                  onChange={(e) => updateTicket(ticket.id, { name: e.target.value })}
                                  className="input"
                                />
                              </div>
                              <div className="stack-xs">
                                <label className="label">Prezzo (centesimi) *</label>
                                <input
                                  type="number"
                                  min="0"
                                  value={ticket.priceCents}
                                  onChange={(e) => updateTicket(ticket.id, { priceCents: parseInt(e.target.value) || 0 })}
                                  className="input"
                                />
                              </div>
                              <div className="stack-xs">
                                <label className="label">Quantità totale *</label>
                                <input
                                  type="number"
                                  min="1"
                                  value={ticket.quantityTotal}
                                  onChange={(e) => updateTicket(ticket.id, { quantityTotal: parseInt(e.target.value) || 1 })}
                                  className="input"
                                />
                              </div>
                              <div className="stack-xs">
                                <label className="label">Max per utente</label>
                                <input
                                  type="number"
                                  min="1"
                                  value={ticket.maxPerUser || ""}
                                  onChange={(e) => updateTicket(ticket.id, { maxPerUser: e.target.value ? parseInt(e.target.value) : null })}
                                  className="input"
                                  placeholder="Illimitato"
                                />
                              </div>
                              <div className="stack-xs">
                                <label className="label">Status</label>
                                <select
                                  value={ticket.status}
                                  onChange={(e) => updateTicket(ticket.id, { status: e.target.value })}
                                  className="input"
                                >
                                  <option value="active">Attivo</option>
                                  <option value="paused">In pausa</option>
                                  <option value="sold_out">Esaurito</option>
                                  <option value="ended">Terminato</option>
                                </select>
                              </div>
                            </div>
                            {/* Canali di vendita in edit mode */}
                            <div className="stack-xs" style={{ marginTop: 12 }}>
                              <label className="label">Canali di vendita</label>
                              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                                  <input
                                    type="checkbox"
                                    checked={(ticket.channels || defaultTicketChannels()).boxoffice}
                                    onChange={(e) =>
                                      updateTicket(ticket.id, {
                                        channels: {
                                          ...(ticket.channels || defaultTicketChannels()),
                                          boxoffice: e.target.checked,
                                        },
                                      })
                                    }
                                  />
                                  <span>Botteghino</span>
                                </label>
                                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                                  <input
                                    type="checkbox"
                                    checked={(ticket.channels || defaultTicketChannels()).online_qr}
                                    onChange={(e) =>
                                      updateTicket(ticket.id, {
                                        channels: {
                                          ...(ticket.channels || defaultTicketChannels()),
                                          online_qr: e.target.checked,
                                        },
                                      })
                                    }
                                  />
                                  <span>Acquisto online con QR</span>
                                </label>
                                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                                  <input
                                    type="checkbox"
                                    checked={(ticket.channels || defaultTicketChannels()).presale_print}
                                    onChange={(e) =>
                                      updateTicket(ticket.id, {
                                        channels: {
                                          ...(ticket.channels || defaultTicketChannels()),
                                          presale_print: e.target.checked,
                                        },
                                      })
                                    }
                                  />
                                  <span>Prevendita fisica stampabile</span>
                                </label>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 8 }}>
                              <button className="btn btn-primary" onClick={() => setEditingTicketId(null)}>
                                Salva modifiche
                              </button>
                              <button className="btn" onClick={() => setEditingTicketId(null)}>
                                Annulla
                              </button>
                            </div>
                          </div>
                        ) : (
                          // View mode
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                            <div className="stack-xs" style={{ flex: 1 }}>
                              <h3 className="h5" style={{ margin: 0 }}>{ticket.name}</h3>
                              <p className="helper" style={{ margin: 0 }}>
                                {formatPrice(ticket.priceCents, ticket.currency)}
                              </p>
                              <p className="small" style={{ margin: "4px 0 0 0", opacity: 0.8 }}>
                                Disponibili: <strong>{ticket.quantityTotal - ticket.quantitySold}</strong> / {ticket.quantityTotal}
                                {ticket.maxPerUser && ` • Max per utente: ${ticket.maxPerUser}`}
                              </p>
                              {ticket.saleStartAt && (
                                <p className="small" style={{ margin: "4px 0 0 0", opacity: 0.7 }}>
                                  Vendita: {formatDate(ticket.saleStartAt)}
                                  {ticket.saleEndAt && ` - ${formatDate(ticket.saleEndAt)}`}
                                </p>
                              )}
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8, alignItems: "center" }}>
                                <span className="badge" style={{ fontSize: 11 }}>
                                  {ticket.status}
                                </span>
                                {/* Canali di vendita */}
                                {(ticket.channels || defaultTicketChannels()).boxoffice && (
                                  <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>
                                    🎫 Botteghino
                                  </span>
                                )}
                                {(ticket.channels || defaultTicketChannels()).online_qr && (
                                  <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>
                                    📱 Online QR
                                  </span>
                                )}
                                {(ticket.channels || defaultTicketChannels()).presale_print && (
                                  <span className="badge" style={{ fontSize: 10, opacity: 0.8 }}>
                                    🖨️ Prevendita
                                  </span>
                                )}
                              </div>
                            </div>
                            {permissions?.canEditTickets && (
                              <div style={{ display: "flex", gap: 8 }}>
                                <button
                                  className="btn"
                                  onClick={() => setEditingTicketId(ticket.id)}
                                >
                                  Modifica
                                </button>
                                <button
                                  className="btn"
                                  onClick={() => deleteTicket(ticket.id)}
                                >
                                  Elimina
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "prLists" && (
        <div className="stack-md">
          <div className="card panel">
            <div className="card-body stack-md">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <h2 className="h3" style={{ margin: 0 }}>Liste PR</h2>
                {viewer && (viewer.isOwner || viewer.isAdmin || viewer.isManager) && (
                  <button
                    className="btn btn-primary"
                    onClick={saveVenuePrSettings}
                    disabled={saving}
                  >
                    {saving ? "Salvataggio..." : "Salva modifiche"}
                  </button>
                )}
                {viewer?.isStaff && (
                  <p className="helper" style={{ margin: 0, opacity: 0.7 }}>Sola lettura</p>
                )}
              </div>

              {/* Role-based layout */}
              {!prOptions ? (
                <p className="helper">Caricamento opzioni PR...</p>
              ) : viewer && (viewer.isOwner || viewer.isAdmin || viewer.isManager) ? (
                /* VENUE ADMIN/MANAGER/OWNER VIEW */
                <div className="stack-md">
                  {/* Toggle enabled */}
                  <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                    <div className="card-body stack-sm">
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={prOptions.enabled}
                          onChange={(e) => setPrOptions({ ...prOptions, enabled: e.target.checked })}
                        />
                        <span className="h4" style={{ margin: 0 }}>Liste PR abilitate per questo evento</span>
                      </label>
                      {!prOptions.enabled && (
                        <p className="helper" style={{ margin: "8px 0 0 28px", opacity: 0.8 }}>
                          Le liste PR sono disabilitate per questo evento. Abilita per permettere ai PR di creare liste.
                        </p>
                      )}
                    </div>
                  </div>

                  {prOptions.enabled && (
                    <>
                      {/* Policy Editor */}
                      <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                        <div className="card-body stack-sm">
                          <h3 className="h4">Policy PR</h3>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                            <div className="stack-xs">
                              <label className="label">Modalità</label>
                              <select
                                value={prOptions.policy.mode}
                                onChange={(e) =>
                                  setPrOptions({
                                    ...prOptions,
                                    policy: { ...prOptions.policy, mode: e.target.value as "FREE" | "INVITO" },
                                  })
                                }
                                className="input"
                              >
                                <option value="FREE">FREE (Lista aperta)</option>
                                <option value="INVITO">INVITO (Solo con invito)</option>
                              </select>
                            </div>
                            <div className="stack-xs">
                              <label className="label">Max per invito</label>
                              <input
                                type="number"
                                min="1"
                                value={prOptions.policy.maxPerInvite || ""}
                                onChange={(e) =>
                                  setPrOptions({
                                    ...prOptions,
                                    policy: { ...prOptions.policy, maxPerInvite: e.target.value ? parseInt(e.target.value) : null },
                                  })
                                }
                                className="input"
                                placeholder="Illimitato"
                              />
                            </div>
                            <div className="stack-xs">
                              <label className="label">Max per lista</label>
                              <input
                                type="number"
                                min="1"
                                value={prOptions.policy.maxPerList || ""}
                                onChange={(e) =>
                                  setPrOptions({
                                    ...prOptions,
                                    policy: { ...prOptions.policy, maxPerList: e.target.value ? parseInt(e.target.value) : null },
                                  })
                                }
                                className="input"
                                placeholder="Illimitato"
                              />
                            </div>
                            <div className="stack-xs">
                              <label className="label">Chiusura iscrizioni</label>
                              <input
                                type="datetime-local"
                                value={
                                  prOptions.policy.closeAt
                                    ? new Date(prOptions.policy.closeAt).toISOString().slice(0, 16)
                                    : ""
                                }
                                onChange={(e) =>
                                  setPrOptions({
                                    ...prOptions,
                                    policy: { ...prOptions.policy, closeAt: e.target.value || null },
                                  })
                                }
                                className="input"
                              />
                            </div>
                            <div className="stack-xs">
                              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                                <input
                                  type="checkbox"
                                  checked={prOptions.policy.requireApproval}
                                  onChange={(e) =>
                                    setPrOptions({
                                      ...prOptions,
                                      policy: { ...prOptions.policy, requireApproval: e.target.checked },
                                    })
                                  }
                                />
                                <span>Richiedi approvazione</span>
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Affiliates Section */}
                      <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                        <div className="card-body stack-sm">
                          <h3 className="h4">PR Affiliati</h3>
                          <div className="stack-xs">
                            <div style={{ display: "flex", gap: 8 }}>
                              <input
                                type="text"
                                value={newAffiliateUserId}
                                onChange={(e) => setNewAffiliateUserId(e.target.value)}
                                className="input"
                                placeholder="User ID (UUID)"
                                style={{ flex: 1 }}
                              />
                              <button
                                className="btn"
                                onClick={() => {
                                  if (newAffiliateUserId.trim()) {
                                    setPrOptions({
                                      ...prOptions,
                                      affiliates: {
                                        ...prOptions.affiliates,
                                        [newAffiliateUserId.trim()]: { enabled: true, cap: null },
                                      },
                                    });
                                    setNewAffiliateUserId("");
                                  }
                                }}
                              >
                                Aggiungi
                              </button>
                            </div>
                            {Object.entries(prOptions.affiliates).map(([userId, affiliate]) => (
                              <div key={userId} className="card glass" style={{ padding: 12 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                                  <div style={{ flex: 1 }}>
                                    <p className="small" style={{ margin: 0, fontFamily: "monospace" }}>{userId}</p>
                                    <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                                      <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                                        <input
                                          type="checkbox"
                                          checked={affiliate.enabled}
                                          onChange={(e) =>
                                            setPrOptions({
                                              ...prOptions,
                                              affiliates: {
                                                ...prOptions.affiliates,
                                                [userId]: { ...affiliate, enabled: e.target.checked },
                                              },
                                            })
                                          }
                                        />
                                        <span className="small">Abilitato</span>
                                      </label>
                                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                        <span className="small">Cap:</span>
                                        <input
                                          type="number"
                                          min="1"
                                          value={affiliate.cap || ""}
                                          onChange={(e) =>
                                            setPrOptions({
                                              ...prOptions,
                                              affiliates: {
                                                ...prOptions.affiliates,
                                                [userId]: { ...affiliate, cap: e.target.value ? parseInt(e.target.value) : null },
                                              },
                                            })
                                          }
                                          className="input"
                                          style={{ width: 80 }}
                                          placeholder="∞"
                                        />
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    className="btn"
                                    onClick={() => {
                                      const newAffiliates = { ...prOptions.affiliates };
                                      delete newAffiliates[userId];
                                      setPrOptions({ ...prOptions, affiliates: newAffiliates });
                                    }}
                                  >
                                    Rimuovi
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Summary of lists per PR */}
                      <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                        <div className="card-body stack-sm">
                          <h3 className="h4">Riepilogo Liste PR</h3>
                          {prOptions.lists.length === 0 ? (
                            <p className="helper">Nessuna lista PR creata</p>
                          ) : (
                            <div className="stack-xs">
                              {prOptions.lists.map((list) => {
                                const totalPax = list.invites.reduce((sum, inv) => sum + inv.pax, 0);
                                return (
                                  <div key={list.id} className="card glass" style={{ padding: 12 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                                      <div style={{ flex: 1 }}>
                                        <p className="small" style={{ margin: 0, fontWeight: 600 }}>{list.name}</p>
                                        <p className="small" style={{ margin: "4px 0 0 0", opacity: 0.8 }}>
                                          PR: {list.ownerUserId} • Inviti: {list.invites.length} • PAX: {totalPax}
                                          {list.cap !== null && ` / ${list.cap}`}
                                        </p>
                                        <p className="small" style={{ margin: "4px 0 0 0", opacity: 0.7 }}>
                                          Modalità: {list.mode} • Status: {list.status}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : viewer?.isPR ? (
                /* PR USER VIEW */
                <div className="stack-md">
                  {!prOptions.enabled ? (
                    <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                      <div className="card-body">
                        <p className="helper">Le liste PR non sono abilitate per questo evento.</p>
                      </div>
                    </div>
                  ) : !permissions?.userId || !prOptions.affiliates[permissions.userId]?.enabled ? (
                    <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                      <div className="card-body">
                        <p className="helper">Non sei abilitato come PR per questo locale.</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* My List Editor */}
                      <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                        <div className="card-body stack-sm">
                          <h3 className="h4">La tua lista</h3>
                          {!myList ? (
                            <div className="stack-sm">
                              <p className="helper">Non hai ancora creato una lista per questo evento.</p>
                              <button
                                className="btn btn-primary"
                                onClick={() => {
                                  setMyList({
                                    id: crypto.randomUUID(),
                                    ownerUserId: permissions!.userId!,
                                    name: "",
                                    mode: prOptions.policy.mode,
                                    cap: null,
                                    closeAt: null,
                                    status: "OPEN",
                                    invites: [],
                                  });
                                }}
                              >
                                Crea la tua lista
                              </button>
                            </div>
                          ) : (
                            <div className="stack-sm">
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                <div className="stack-xs">
                                  <label className="label">Nome lista *</label>
                                  <input
                                    type="text"
                                    value={myList.name}
                                    onChange={(e) => setMyList({ ...myList, name: e.target.value })}
                                    className="input"
                                  />
                                </div>
                                {prOptions.policy.mode === "INVITO" && (
                                  <div className="stack-xs">
                                    <label className="label">Modalità</label>
                                    <select
                                      value={myList.mode}
                                      onChange={(e) => setMyList({ ...myList, mode: e.target.value as "FREE" | "INVITO" })}
                                      className="input"
                                    >
                                      <option value="INVITO">INVITO</option>
                                    </select>
                                  </div>
                                )}
                                <div className="stack-xs">
                                  <label className="label">Capacità</label>
                                  <input
                                    type="number"
                                    min="1"
                                    max={prOptions.policy.maxPerList || undefined}
                                    value={myList.cap || ""}
                                    onChange={(e) => setMyList({ ...myList, cap: e.target.value ? parseInt(e.target.value) : null })}
                                    className="input"
                                  />
                                </div>
                                <div className="stack-xs">
                                  <label className="label">Chiusura iscrizioni</label>
                                  <input
                                    type="datetime-local"
                                    value={
                                      myList.closeAt ? new Date(myList.closeAt).toISOString().slice(0, 16) : ""
                                    }
                                    onChange={(e) => setMyList({ ...myList, closeAt: e.target.value || null })}
                                    className="input"
                                    max={
                                      prOptions.policy.closeAt
                                        ? new Date(prOptions.policy.closeAt).toISOString().slice(0, 16)
                                        : undefined
                                    }
                                  />
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: 8 }}>
                                <button className="btn btn-primary" onClick={saveMyList} disabled={!myList.name?.trim()}>
                                  Salva modifiche
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Invites section (only if mode INVITO) */}
                          {myList && myList.mode === "INVITO" && (
                            <div className="stack-sm" style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
                              <h4 className="h5">Inviti</h4>
                              <div className="stack-xs">
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8 }}>
                                  <input
                                    type="text"
                                    value={newInvite.name || ""}
                                    onChange={(e) => setNewInvite({ ...newInvite, name: e.target.value })}
                                    className="input"
                                    placeholder="Nome"
                                  />
                                  <input
                                    type="number"
                                    min="1"
                                    max={prOptions.policy.maxPerInvite || undefined}
                                    value={newInvite.pax || 1}
                                    onChange={(e) => setNewInvite({ ...newInvite, pax: parseInt(e.target.value) || 1 })}
                                    className="input"
                                    placeholder="PAX"
                                  />
                                  <input
                                    type="text"
                                    value={newInvite.note || ""}
                                    onChange={(e) => setNewInvite({ ...newInvite, note: e.target.value || null })}
                                    className="input"
                                    placeholder="Note (opzionale)"
                                  />
                                  <button
                                    className="btn btn-primary"
                                    onClick={() => {
                                      if (newInvite.name?.trim() && newInvite.pax) {
                                        saveInvite(myList.id, newInvite);
                                      }
                                    }}
                                    disabled={!newInvite.name?.trim() || !newInvite.pax}
                                  >
                                    Aggiungi
                                  </button>
                                </div>
                              </div>
                              {myList.invites.length === 0 ? (
                                <p className="helper">Nessun invito creato</p>
                              ) : (
                                <div className="stack-xs" style={{ marginTop: 12 }}>
                                  {myList.invites.map((invite) => {
                                    // Assicura che ogni invito abbia un codice
                                    const inviteCode = invite.code || generateInviteCode();
                                    const inviteLink = `/invite/${inviteCode}`;
                                    const statusColors: Record<string, string> = {
                                      PENDING: "var(--bg-elev)",
                                      CONFIRMED: "var(--accent)",
                                      CHECKED_IN: "#4caf50",
                                      NO_SHOW: "#f44336",
                                    };
                                    const statusLabels: Record<string, string> = {
                                      PENDING: "In attesa",
                                      CONFIRMED: "Confermato",
                                      CHECKED_IN: "Check-in",
                                      NO_SHOW: "No show",
                                    };

                                    return (
                                      <div key={invite.id} className="card glass" style={{ padding: 12 }}>
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                                          <div style={{ flex: 1 }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                                              <p className="small" style={{ margin: 0, fontWeight: 600 }}>{invite.name}</p>
                                              <span
                                                className="badge"
                                                style={{
                                                  fontSize: 10,
                                                  backgroundColor: statusColors[invite.status] || "var(--bg-elev)",
                                                  color: invite.status === "CONFIRMED" || invite.status === "CHECKED_IN" ? "var(--bg)" : "var(--text)",
                                                }}
                                              >
                                                {statusLabels[invite.status] || invite.status}
                                              </span>
                                            </div>
                                            <p className="small" style={{ margin: "4px 0 0 0", opacity: 0.8 }}>
                                              PAX: <strong>{invite.pax}</strong>
                                            </p>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                                              <p className="small" style={{ margin: 0, fontFamily: "monospace", fontSize: 13, fontWeight: 600 }}>
                                                Codice: {inviteCode}
                                              </p>
                                              <button
                                                className="btn"
                                                style={{ padding: "4px 8px", fontSize: 12 }}
                                                onClick={() => copyInviteLink(inviteCode)}
                                              >
                                                📋 Copia link
                                              </button>
                                            </div>
                                            {invite.note && (
                                              <p className="small" style={{ margin: "8px 0 0 0", opacity: 0.7 }}>
                                                Note: {invite.note}
                                              </p>
                                            )}
                                          </div>
                                          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                                            <select
                                              value={invite.status}
                                              onChange={(e) => {
                                                saveInvite(myList.id, { ...invite, status: e.target.value as any });
                                              }}
                                              className="input"
                                              style={{ width: "auto", minWidth: 140 }}
                                            >
                                              <option value="PENDING">PENDING</option>
                                              <option value="CONFIRMED">CONFIRMED</option>
                                              <option value="CHECKED_IN">CHECKED_IN</option>
                                              <option value="NO_SHOW">NO_SHOW</option>
                                            </select>
                                            <button className="btn" onClick={() => deleteInvite(myList.id, invite.id)}>
                                              Elimina
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* FREE mode: show counters */}
                          {myList && myList.mode === "FREE" && (
                            <div className="stack-sm" style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
                              <h4 className="h5">Riepilogo</h4>
                              <div className="card glass" style={{ padding: 12 }}>
                                <p className="small" style={{ margin: 0 }}>
                                  Status: <strong>{myList.status}</strong>
                                </p>
                                {myList.cap !== null && (
                                  <p className="small" style={{ margin: "4px 0 0 0" }}>
                                    Capacità: {myList.cap}
                                  </p>
                                )}
                                {myList.closeAt && (
                                  <p className="small" style={{ margin: "4px 0 0 0" }}>
                                    Chiusura: {formatDate(myList.closeAt)}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : viewer?.isStaff ? (
                /* STAFF VIEW - Read-only */
                <div className="stack-md">
                  <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                    <div className="card-body stack-sm">
                      <h3 className="h4">Riepilogo Liste PR</h3>
                      <div className="stack-xs">
                        <p className="small">
                          <strong>Abilitato:</strong> {prOptions.enabled ? "Sì" : "No"}
                        </p>
                        {prOptions.enabled && (
                          <>
                            <p className="small">
                              <strong>Modalità:</strong> {prOptions.policy.mode}
                            </p>
                            {prOptions.policy.closeAt && (
                              <p className="small">
                                <strong>Chiusura iscrizioni:</strong> {formatDate(prOptions.policy.closeAt)}
                              </p>
                            )}
                            <p className="small">
                              <strong>Totale liste:</strong> {prOptions.lists.length}
                            </p>
                            <p className="small">
                              <strong>Totale inviti:</strong> {prOptions.lists.reduce((sum, list) => sum + list.invites.length, 0)}
                            </p>
                            <p className="small">
                              <strong>Totale PAX:</strong> {prOptions.lists.reduce((sum, list) => sum + list.invites.reduce((s, inv) => s + inv.pax, 0), 0)}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="helper">Caricamento...</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
