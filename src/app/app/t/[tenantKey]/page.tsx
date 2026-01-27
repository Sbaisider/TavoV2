// src/app/app/t/[tenantKey]/page.tsx
/*
TEST MANUALE:
1. Apri /app/t/<uuid> -> deve caricare tenant e eventi
2. Apri /app/t/<slug> -> deve caricare tenant e eventi
3. Click su evento -> deve aprire /app/e/<eventId>
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { TenantPublicDTO, EventPublicDTO } from "@/app/api/public/types";

type Tenant = TenantPublicDTO;
type Event = EventPublicDTO;

export default function TenantDetailPage() {
  const params = useParams();
  const tenantKey = params.tenantKey as string;

  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isDev = process.env.NODE_ENV !== "production";

  useEffect(() => {
    loadData();
  }, [tenantKey]);

  async function loadData() {
    try {
      setLoading(true);
      setError(null);

      // Load tenant
      const tenantRes = await fetch(`/api/public/tenants/${tenantKey}`, {
        cache: "no-store",
      });
      const tenantJson = await tenantRes.json();

      if (!tenantRes.ok || !tenantJson?.ok) {
        setError(tenantJson?.error?.message || "Tenant non trovato");
        return;
      }

      setTenant(tenantJson.data);

      // Load events
      const eventsRes = await fetch(`/api/public/tenants/${tenantKey}/events`, {
        cache: "no-store",
      });
      const eventsJson = await eventsRes.json();

      if (eventsRes.ok && eventsJson?.ok) {
        setEvents(eventsJson.data?.items || []);
      }
    } catch (err) {
      setError("Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <p className="helper">Caricamento...</p>
      </div>
    );
  }

  if (error || !tenant) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <div className="alert alert-danger" role="alert">
          {error || "Tenant non trovato"}
        </div>
        <Link href="/app" className="btn">
          ← Torna alla lista
        </Link>
      </div>
    );
  }

  return (
    <div className="container" style={{ padding: 24, maxWidth: 800 }}>
      <div className="stack-lg">
        {/* Header tenant */}
        <header className="stack-sm">
          <Link href="/app" className="link-btn" style={{ display: "inline-block" }}>
            ← Torna alla lista
          </Link>
          <h1 className="h1">{tenant.name}</h1>
          {tenant.city && (
            <p className="helper" style={{ margin: 0 }}>
              {tenant.city}
            </p>
          )}
        </header>

        {/* Lista eventi */}
        <section className="stack-md">
          <h2 className="h2">Prossimi eventi</h2>
          {events.length === 0 ? (
            <div className="card">
              <p className="helper">Nessun evento disponibile</p>
            </div>
          ) : (
            <div className="stack-sm">
              {events.map((event) => (
                <div key={event.id} className="card">
                  <div className="card-body">
                    <h3 className="h3" style={{ margin: 0 }}>
                      {event.title}
                    </h3>
                    <p className="helper" style={{ marginTop: 8, marginBottom: 0 }}>
                      {new Date(event.startAt).toLocaleString("it-IT", {
                        dateStyle: "full",
                        timeStyle: "short",
                      })}
                    </p>
                    {event.description && (
                      <p className="helper" style={{ marginTop: 8, marginBottom: 12 }}>
                        {event.description}
                      </p>
                    )}
                    <Link
                      href={`/app/e/${event.id}`}
                      className="btn btn-primary"
                      style={{ display: "inline-block", marginTop: 8 }}
                    >
                      Vedi dettagli
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Debug box (DEV-ONLY) */}
        {isDev && (
          <div
            className="card"
            style={{
              backgroundColor: "var(--bg-secondary, #f5f5f5)",
              padding: 16,
              border: "1px solid var(--border, #ddd)",
              fontSize: "12px",
              fontFamily: "monospace",
            }}
          >
            <div className="stack-sm">
              <p className="label" style={{ margin: 0, fontSize: "13px", fontWeight: 700 }}>
                Debug (dev)
              </p>
              <div>
                <div><strong>Tenant Key:</strong> {tenantKey}</div>
                <div><strong>Tenant ID:</strong> {tenant.id}</div>
                <div><strong>Events:</strong> {events.length}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
