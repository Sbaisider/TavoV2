// src/app/app/e/[eventId]/page.tsx
/*
TEST MANUALE:
1. Apri /app/e/<eventId> -> deve caricare evento, tenant e ticket types
2. Click "Acquista" su un ticket type -> deve chiamare /api/checkout/create e redirect a Stripe
3. Gestione errori: mostra messaggio se checkout fallisce
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { EventPublicDTO, TicketTypePublicDTO, TenantPublicDTO } from "@/app/api/public/types";

type EventDetailResponse = {
  event: EventPublicDTO;
  tenant: TenantPublicDTO;
  ticketTypes: TicketTypePublicDTO[];
};

export default function EventDetailPage() {
  const params = useParams();
  const eventId = params.eventId as string;

  const [data, setData] = useState<EventDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState<string | null>(null); // ticketTypeId in acquisto
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  const isDev = process.env.NODE_ENV !== "production";

  useEffect(() => {
    loadEvent();
  }, [eventId]);

  async function loadEvent() {
    try {
      setLoading(true);
      setError(null);
      setPurchaseError(null);

      const res = await fetch(`/api/public/events/${eventId}`, {
        cache: "no-store",
      });
      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || "Evento non trovato");
        return;
      }

      setData(json.data);
    } catch (err) {
      setError("Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  async function handlePurchase(ticketTypeId: string) {
    try {
      setPurchasing(ticketTypeId);
      setPurchaseError(null);

      const res = await fetch("/api/checkout/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          ticketTypeId,
          quantity: 1, // per ora sempre 1, può essere esteso
        }),
      });

      const json = await res.json();

      if (!res.ok || !json?.ok) {
        setPurchaseError(json?.error?.message || "Errore durante l'acquisto");
        return;
      }

      // Redirect a Stripe Checkout
      if (json.data?.checkoutUrl) {
        window.location.href = json.data.checkoutUrl;
      } else {
        setPurchaseError("URL checkout non disponibile");
      }
    } catch (err) {
      setPurchaseError("Errore di rete durante l'acquisto");
    } finally {
      setPurchasing(null);
    }
  }

  function formatPrice(cents: number, currency: string): string {
    const amount = (cents / 100).toFixed(2);
    return new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: currency || "EUR",
    }).format(parseFloat(amount));
  }

  if (loading) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <p className="helper">Caricamento...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <div className="alert alert-danger" role="alert">
          {error || "Evento non trovato"}
        </div>
        <Link href="/app" className="btn">
          ← Torna alla lista
        </Link>
      </div>
    );
  }

  const { event, tenant, ticketTypes } = data;

  return (
    <div className="container" style={{ padding: 24, maxWidth: 800 }}>
      <div className="stack-lg">
        {/* Header */}
        <header className="stack-sm">
          <Link href={`/app/t/${tenant.id}`} className="link-btn" style={{ display: "inline-block" }}>
            ← Torna a {tenant.name}
          </Link>
          <h1 className="h1">{event.title}</h1>
          <div className="stack-xs">
            <p className="helper" style={{ margin: 0 }}>
              <strong>Data:</strong>{" "}
              {new Date(event.startAt).toLocaleString("it-IT", {
                dateStyle: "full",
                timeStyle: "short",
              })}
            </p>
            <p className="helper" style={{ margin: 0 }}>
              <strong>Locale:</strong> {tenant.name}
              {tenant.city && ` - ${tenant.city}`}
            </p>
          </div>
          {event.description && (
            <div className="card" style={{ marginTop: 16 }}>
              <p className="helper" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                {event.description}
              </p>
            </div>
          )}
        </header>

        {/* Ticket Types */}
        <section className="stack-md">
          <h2 className="h2">Biglietti disponibili</h2>
          {ticketTypes.length === 0 ? (
            <div className="card">
              <p className="helper">Nessun biglietto disponibile al momento</p>
            </div>
          ) : (
            <div className="stack-sm">
              {ticketTypes.map((tt) => {
                const isPurchasing = purchasing === tt.id;
                const isAvailable = tt.available === undefined || tt.available > 0;
                const isSoldOut = tt.available !== undefined && tt.available === 0;

                return (
                  <div key={tt.id} className="card">
                    <div className="card-body">
                      <div className="stack-sm">
                        <div>
                          <h3 className="h3" style={{ margin: 0 }}>
                            {tt.name}
                          </h3>
                          {tt.description && (
                            <p className="helper" style={{ marginTop: 4, marginBottom: 0 }}>
                              {tt.description}
                            </p>
                          )}
                        </div>

                        <div className="stack-xs">
                          <p className="helper" style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>
                            {formatPrice(tt.priceCents, tt.currency)}
                          </p>
                          {tt.capacity !== undefined && (
                            <p className="helper" style={{ margin: 0, fontSize: "14px" }}>
                              {isSoldOut ? (
                                <span style={{ color: "var(--danger, #dc3545)" }}>Esaurito</span>
                              ) : (
                                <span>
                                  Disponibili: {tt.available} / {tt.capacity}
                                </span>
                              )}
                            </p>
                          )}
                        </div>

                        {purchaseError && purchasing === tt.id && (
                          <div className="alert alert-danger" role="alert" style={{ marginTop: 8 }}>
                            {purchaseError}
                          </div>
                        )}

                        <button
                          onClick={() => handlePurchase(tt.id)}
                          disabled={isPurchasing || !isAvailable || isSoldOut}
                          className="btn btn-primary"
                          style={{ marginTop: 8, minWidth: 120 }}
                        >
                          {isPurchasing ? "Caricamento..." : isSoldOut ? "Esaurito" : "Acquista"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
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
                <div><strong>Event ID:</strong> {eventId}</div>
                <div><strong>Event Title:</strong> {event.title}</div>
                <div><strong>Tenant:</strong> {tenant.name}</div>
                <div><strong>Ticket Types:</strong> {ticketTypes.length}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
