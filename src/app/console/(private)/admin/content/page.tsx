// src/app/console/(private)/admin/content/page.tsx
/*
TEST MANUALE:
1. Vai su /console/admin/content (loggato come platform admin)
2. Crea tenant
3. Seleziona tenant
4. Crea evento
5. Pubblica evento
*/
"use client";

import { useEffect, useState } from "react";

type Tenant = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  status: string;
};

type Event = {
  id: string;
  name: string;
  date: string;
  status: string;
  notes: string | null;
};

export default function AdminContentPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form tenant
  const [showTenantForm, setShowTenantForm] = useState(false);
  const [tenantForm, setTenantForm] = useState({ name: "", slug: "", city: "" });

  // Form evento
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventForm, setEventForm] = useState({ name: "", date: "", notes: "" });

  useEffect(() => {
    loadTenants();
  }, []);

  useEffect(() => {
    if (selectedTenantId) {
      loadEvents(selectedTenantId);
    } else {
      setEvents([]);
    }
  }, [selectedTenantId]);

  async function loadTenants() {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/tenants", { cache: "no-store" });
      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error || "Errore caricamento tenant");
        return;
      }

      setTenants(json.data || []);
    } catch (err) {
      setError("Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  async function loadEvents(tenantId: string) {
    try {
      setError(null);
      const res = await fetch(`/api/admin/tenants/${tenantId}/events`, {
        cache: "no-store",
      });
      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error || "Errore caricamento eventi");
        return;
      }

      setEvents(json.data || []);
    } catch (err) {
      setError("Errore di rete");
    }
  }

  async function handleCreateTenant(e: React.FormEvent) {
    e.preventDefault();
    try {
      setError(null);
      const res = await fetch("/api/admin/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tenantForm),
      });
      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || "Errore creazione tenant");
        return;
      }

      setShowTenantForm(false);
      setTenantForm({ name: "", slug: "", city: "" });
      await loadTenants();
    } catch (err) {
      setError("Errore di rete");
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTenantId) {
      setError("Seleziona un tenant");
      return;
    }

    try {
      setError(null);
      const res = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: selectedTenantId,
          name: eventForm.name,
          date: new Date(eventForm.date).toISOString(),
          notes: eventForm.notes || undefined,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || "Errore creazione evento");
        return;
      }

      setShowEventForm(false);
      setEventForm({ name: "", date: "", notes: "" });
      await loadEvents(selectedTenantId);
    } catch (err) {
      setError("Errore di rete");
    }
  }

  async function handlePublishEvent(eventId: string, currentStatus: string) {
    const action = currentStatus === "published" ? "unpublish" : "publish";
    try {
      setError(null);
      const res = await fetch(`/api/admin/events/${eventId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || "Errore pubblicazione");
        return;
      }

      await loadEvents(selectedTenantId);
    } catch (err) {
      setError("Errore di rete");
    }
  }

  return (
    <div className="container" style={{ padding: 24, maxWidth: 1000 }}>
      <div className="stack-lg">
        {/* Header */}
        <header className="stack-sm">
          <h1 className="h1">Gestione Contenuti</h1>
          <p className="helper">Crea tenant ed eventi (solo platform admin)</p>
        </header>

        {/* Error */}
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}

        {/* Sezione Tenant */}
        <section className="stack-md">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 className="h2" style={{ margin: 0 }}>
              Tenant (Locali)
            </h2>
            <button
              className="btn btn-primary"
              onClick={() => setShowTenantForm(!showTenantForm)}
            >
              {showTenantForm ? "Annulla" : "+ Crea Tenant"}
            </button>
          </div>

          {/* Form crea tenant */}
          {showTenantForm && (
            <div className="card">
              <form onSubmit={handleCreateTenant} className="stack-sm">
                <div>
                  <label className="label">Nome locale *</label>
                  <input
                    type="text"
                    className="input"
                    value={tenantForm.name}
                    onChange={(e) => setTenantForm({ ...tenantForm, name: e.target.value })}
                    required
                    placeholder="Es: Demo Club"
                  />
                </div>
                <div>
                  <label className="label">Slug (opzionale)</label>
                  <input
                    type="text"
                    className="input"
                    value={tenantForm.slug}
                    onChange={(e) => setTenantForm({ ...tenantForm, slug: e.target.value })}
                    placeholder="Es: demo-club (auto-generato se vuoto)"
                  />
                </div>
                <div>
                  <label className="label">Città (opzionale)</label>
                  <input
                    type="text"
                    className="input"
                    value={tenantForm.city}
                    onChange={(e) => setTenantForm({ ...tenantForm, city: e.target.value })}
                    placeholder="Es: Milano"
                  />
                </div>
                <button type="submit" className="btn btn-primary">
                  Crea Tenant
                </button>
              </form>
            </div>
          )}

          {/* Lista tenant */}
          {loading ? (
            <p className="helper">Caricamento...</p>
          ) : tenants.length === 0 ? (
            <div className="card">
              <p className="helper">Nessun tenant trovato</p>
            </div>
          ) : (
            <div className="stack-sm">
              {tenants.map((t) => (
                <div
                  key={t.id}
                  className={`card ${selectedTenantId === t.id ? "border-primary" : ""}`}
                  style={{
                    cursor: "pointer",
                    border: selectedTenantId === t.id ? "2px solid var(--primary)" : undefined,
                  }}
                  onClick={() => setSelectedTenantId(t.id)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <h3 className="h3" style={{ margin: 0 }}>
                        {t.name}
                      </h3>
                      <p className="helper" style={{ margin: 0 }}>
                        {t.slug} {t.city && `• ${t.city}`} • {t.status}
                      </p>
                    </div>
                    {selectedTenantId === t.id && (
                      <span className="badge" style={{ backgroundColor: "var(--primary)" }}>
                        Selezionato
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Sezione Eventi */}
        {selectedTenantId && (
          <section className="stack-md">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 className="h2" style={{ margin: 0 }}>
                Eventi
              </h2>
              <button
                className="btn btn-primary"
                onClick={() => setShowEventForm(!showEventForm)}
              >
                {showEventForm ? "Annulla" : "+ Crea Evento"}
              </button>
            </div>

            {/* Form crea evento */}
            {showEventForm && (
              <div className="card">
                <form onSubmit={handleCreateEvent} className="stack-sm">
                  <div>
                    <label className="label">Nome evento *</label>
                    <input
                      type="text"
                      className="input"
                      value={eventForm.name}
                      onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                      required
                      placeholder="Es: Serata Elettronica"
                    />
                  </div>
                  <div>
                    <label className="label">Data e ora *</label>
                    <input
                      type="datetime-local"
                      className="input"
                      value={eventForm.date}
                      onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Note (opzionale)</label>
                    <textarea
                      className="input"
                      value={eventForm.notes}
                      onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })}
                      rows={3}
                      placeholder="Descrizione evento..."
                    />
                  </div>
                  <button type="submit" className="btn btn-primary">
                    Crea Evento
                  </button>
                </form>
              </div>
            )}

            {/* Lista eventi */}
            {events.length === 0 ? (
              <div className="card">
                <p className="helper">Nessun evento trovato per questo tenant</p>
              </div>
            ) : (
              <div className="stack-sm">
                {events.map((e) => (
                  <div key={e.id} className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                      <div>
                        <h3 className="h3" style={{ margin: 0 }}>
                          {e.name}
                        </h3>
                        <p className="helper" style={{ margin: 0 }}>
                          {new Date(e.date).toLocaleString("it-IT")} • Status: {e.status}
                        </p>
                        {e.notes && (
                          <p className="helper" style={{ marginTop: 4, marginBottom: 0 }}>
                            {e.notes}
                          </p>
                        )}
                      </div>
                      <button
                        className={`btn ${e.status === "published" ? "btn-secondary" : "btn-primary"}`}
                        onClick={() => handlePublishEvent(e.id, e.status)}
                      >
                        {e.status === "published" ? "Unpublish" : "Publish"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {!selectedTenantId && (
          <div className="card">
            <p className="helper">Seleziona un tenant per gestire i suoi eventi</p>
          </div>
        )}
      </div>
    </div>
  );
}
