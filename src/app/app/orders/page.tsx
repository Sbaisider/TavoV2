// src/app/app/orders/page.tsx
/*
TEST MANUALE:
1. Vai su /app/orders (loggato) -> mostra lista ordini
2. Se success=1 in query params -> mostra banner "Pagamento riuscito"
3. Se nessun ordine -> mostra messaggio
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

type OrderItem = {
  id: string;
  ticketTypeId: string;
  quantity: number;
  priceCents: number;
  currency: string;
};

type Order = {
  id: string;
  status: string;
  totalCents: number;
  currency: string;
  createdAt: string | null;
  paidAt: string | null;
  event: {
    id: string;
    title: string;
    startAt: string | null;
  } | null;
  items: OrderItem[];
};

export default function OrdersPage() {
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

  const showSuccess = searchParams?.get("success") === "1";
  const sessionId = searchParams?.get("session_id");

  useEffect(() => {
    checkAuthAndLoad();
  }, []);

  async function checkAuthAndLoad() {
    try {
      // Verifica autenticazione
      const meRes = await fetch("/api/me", { cache: "no-store" });
      const meJson = await meRes.json();

      if (!meRes.ok || !meJson?.ok) {
        setIsLoggedIn(false);
        setLoading(false);
        return;
      }

      setIsLoggedIn(true);

      // Carica ordini
      const ordersRes = await fetch("/api/me/orders", { cache: "no-store" });
      const ordersJson = await ordersRes.json();

      if (!ordersRes.ok || !ordersJson?.ok) {
        setError(ordersJson?.error?.message || "Errore nel caricamento ordini");
        return;
      }

      setOrders(ordersJson.items || []);
    } catch (err) {
      setError("Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  function formatPrice(cents: number, currency: string): string {
    const amount = (cents / 100).toFixed(2);
    return new Intl.NumberFormat("it-IT", {
      style: "currency",
      currency: currency || "EUR",
    }).format(parseFloat(amount));
  }

  function getStatusLabel(status: string): string {
    switch (status) {
      case "paid":
        return "Pagato";
      case "pending":
        return "In attesa";
      case "cancelled":
        return "Annullato";
      case "expired":
        return "Scaduto";
      default:
        return status;
    }
  }

  function getStatusColor(status: string): string {
    switch (status) {
      case "paid":
        return "var(--success, #28a745)";
      case "pending":
        return "var(--warning, #ffc107)";
      case "cancelled":
      case "expired":
        return "var(--danger, #dc3545)";
      default:
        return "var(--text, #333)";
    }
  }

  if (loading) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <p className="helper">Caricamento...</p>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="container" style={{ padding: 24 }}>
        <div className="alert alert-danger" role="alert">
          Devi essere loggato per vedere i tuoi ordini
        </div>
        <Link href="/console/login?returnTo=/app/orders" className="btn btn-primary">
          Accedi
        </Link>
      </div>
    );
  }

  return (
    <div className="container" style={{ padding: 24, maxWidth: 800 }}>
      <div className="stack-lg">
        {/* Header */}
        <header className="stack-sm">
          <Link href="/app" className="link-btn" style={{ display: "inline-block" }}>
            ← Torna alla lista
          </Link>
          <h1 className="h1">I miei ordini</h1>
        </header>

        {/* Success banner */}
        {showSuccess && (
          <div className="alert" role="alert" style={{ backgroundColor: "var(--success, #d4edda)", color: "var(--success-text, #155724)", border: "1px solid var(--success-border, #c3e6cb)" }}>
            ✅ Pagamento completato con successo!
            {sessionId && (
              <div style={{ fontSize: "12px", marginTop: 4, opacity: 0.8 }}>
                Session ID: {sessionId}
              </div>
            )}
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}

        {/* Lista ordini */}
        {orders.length === 0 ? (
          <div className="card">
            <p className="helper">Nessun ordine trovato</p>
            <Link href="/app" className="btn btn-primary" style={{ marginTop: 16 }}>
              Sfoglia eventi
            </Link>
          </div>
        ) : (
          <div className="stack-sm">
            {orders.map((order) => (
              <div key={order.id} className="card">
                <div className="card-body">
                  <div className="stack-md">
                    {/* Header ordine */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                      <div>
                        <h3 className="h3" style={{ margin: 0 }}>
                          {order.event?.title || "Evento"}
                        </h3>
                        {order.event?.startAt && (
                          <p className="helper" style={{ marginTop: 4, marginBottom: 0 }}>
                            {new Date(order.event.startAt).toLocaleString("it-IT", {
                              dateStyle: "full",
                              timeStyle: "short",
                            })}
                          </p>
                        )}
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <p className="helper" style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>
                          {formatPrice(order.totalCents, order.currency)}
                        </p>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "4px 8px",
                            borderRadius: 4,
                            fontSize: "12px",
                            fontWeight: 600,
                            backgroundColor: getStatusColor(order.status) + "20",
                            color: getStatusColor(order.status),
                            marginTop: 4,
                          }}
                        >
                          {getStatusLabel(order.status)}
                        </span>
                      </div>
                    </div>

                    {/* Items */}
                    {order.items.length > 0 && (
                      <div className="stack-xs" style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border, #ddd)" }}>
                        {order.items.map((item) => (
                          <div key={item.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "14px" }}>
                            <span>
                              {item.quantity}x Biglietto {item.ticketTypeId.substring(0, 8)}...
                            </span>
                            <span>{formatPrice(item.priceCents * item.quantity, item.currency)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Date */}
                    {order.paidAt && (
                      <p className="helper" style={{ margin: 0, fontSize: "12px", opacity: 0.7 }}>
                        Pagato il: {new Date(order.paidAt).toLocaleString("it-IT")}
                      </p>
                    )}
                    {order.createdAt && !order.paidAt && (
                      <p className="helper" style={{ margin: 0, fontSize: "12px", opacity: 0.7 }}>
                        Creato il: {new Date(order.createdAt).toLocaleString("it-IT")}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
