"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type ApiError = { code?: string; message?: string; requestId?: string };

type Location = { id: string; name: string; type: string };
type StockItem = { productId: string; name: string; unit: string; qty: number };
type MoveItem = {
  id: string;
  createdAt: string | null;
  type: string;
  fromName: string | null;
  toName: string | null;
  productName: string;
  qty: number;
};
type ProductMini = { id: string; name: string; unit: string; category: string | null };

type DashboardData = {
  locations: Location[];
  selectedLocationId: string | null;
  stock: StockItem[];
  recentMoves: MoveItem[];
  products: ProductMini[];
  barAssortmentByBarId: Record<string, string[]>;
};

type Mode = "LOAD" | "TRANSFER" | "CONSUME";
type CartLine = { productId: string; name: string; unit: string; qty: number };

function reasonLabel(reason: string) {
  switch (reason) {
    case "load": return "Carico";
    case "transfer": return "Trasferimento";
    case "consume": return "Consumo";
    case "adjust": return "Rettifica";
    default: return reason;
  }
}

const CartList = React.memo(function CartList({
  lines,
  focusedIndex,
  onQty,
  onRemove,
  onFocusRow,
}: {
  lines: CartLine[];
  focusedIndex: number;
  onQty: (i: number, delta: number) => void;
  onRemove: (i: number) => void;
  onFocusRow: (i: number) => void;
}) {
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {lines.map((l, i) => (
        <li
          key={`${l.productId}-${i}`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") { e.preventDefault(); onQty(i, 1); }
            if (e.key === "ArrowDown") { e.preventDefault(); onQty(i, -1); }
            if (e.key === "Backspace") { e.preventDefault(); onRemove(i); }
          }}
          onFocus={() => onFocusRow(i)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "6px 8px",
            borderBottom: "1px solid var(--line)",
            outline: focusedIndex === i ? "2px solid var(--primary)" : "none",
            outlineOffset: -1,
          }}
        >
          <span style={{ flex: 1, fontSize: 14 }}>{l.name}</span>
          <span style={{ fontWeight: 600, minWidth: 32, textAlign: "right" }}>{l.qty}</span>
        </li>
      ))}
    </ul>
  );
});

const StockPanel = React.memo(function StockPanel({ stock }: { stock: StockItem[] }) {
  return (
    <div style={{ fontSize: 13 }}>
      {stock.length ? (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {stock.slice(0, 15).map((s) => (
              <tr key={s.productId} style={{ borderBottom: "1px solid var(--line)" }}>
                <td style={{ padding: "4px 6px" }}>{s.name}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 600 }}>{s.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p style={{ margin: 0, opacity: 0.8 }}>Nessuna giacenza</p>
      )}
    </div>
  );
});

const MovesPanel = React.memo(function MovesPanel({ moves }: { moves: MoveItem[] }) {
  return (
    <div style={{ fontSize: 13 }}>
      {moves.length ? (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {moves.map((m) => (
              <tr key={m.id} style={{ borderBottom: "1px solid var(--line)" }}>
                <td style={{ padding: "4px 6px" }}>{m.productName}</td>
                <td style={{ padding: "4px 6px", opacity: 0.8 }}>{reasonLabel(m.type)}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 600 }}>{m.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p style={{ margin: 0, opacity: 0.8 }}>Nessun movimento</p>
      )}
    </div>
  );
});

export default function MagazzinoPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("LOAD");
  const [locationId, setLocationId] = useState<string | null>(null);
  const [fromLocationId, setFromLocationId] = useState<string | null>(null);
  const [toLocationId, setToLocationId] = useState<string | null>(null);
  const [productQuery, setProductQuery] = useState("");
  const [qty, setQty] = useState(1);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartFocusedIndex, setCartFocusedIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showStock, setShowStock] = useState(false);
  const [showMoves, setShowMoves] = useState(false);
  const productInputRef = useRef<HTMLInputElement | null>(null);

  const fetchDashboard = useCallback(async (locId?: string | null) => {
    setError(null);
    const url = new URL("/api/console/magazzino/dashboard", window.location.origin);
    const id = locId ?? locationId;
    if (id) url.searchParams.set("locationId", id);
    const res = await fetch(url.toString());
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      const data = json.data as DashboardData;
      setDashboard(data);
      setLocationId(data.selectedLocationId ?? null);
      return data;
    }
    setError({
      code: json?.error?.code ?? "ERROR",
      message: json?.error?.message ?? "Errore",
      requestId: json?.requestId,
    });
    return null;
  }, [locationId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const data = await fetchDashboard(null);
      if (cancelled) return;
      if (data) {
        const warehouses = data.locations.filter((l) => l.type === "warehouse");
        const bars = data.locations.filter((l) => l.type === "bar");
        const centrale = warehouses[0]?.id ?? null;
        setFromLocationId(centrale);
        setToLocationId(centrale ?? bars[0]?.id ?? null);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [fetchDashboard]);

  const locations = dashboard?.locations ?? [];
  const warehouses = useMemo(() => locations.filter((l) => l.type === "warehouse"), [locations]);
  const bars = useMemo(() => locations.filter((l) => l.type === "bar"), [locations]);
  const centraleId = warehouses[0]?.id ?? null;

  const barAssortmentSet = useMemo(() => {
    if (!dashboard) return null;
    const barId = mode === "TRANSFER" ? toLocationId : mode === "CONSUME" ? fromLocationId : null;
    if (!barId) return null;
    const ids = dashboard.barAssortmentByBarId?.[barId] ?? [];
    return new Set(ids);
  }, [dashboard, mode, toLocationId, fromLocationId]);

  const suggestions = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!dashboard || q.length === 0) return [];
    const filtered = dashboard.products
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 10);
    if (barAssortmentSet && barAssortmentSet.size > 0)
      return filtered.filter((p) => barAssortmentSet.has(p.id));
    return filtered;
  }, [dashboard, productQuery, barAssortmentSet]);

  const addLine = useCallback(
    (override?: { product: ProductMini; qty: number }) => {
      const p = override?.product ?? suggestions[0];
      const q = override?.qty ?? Math.max(1, Math.floor(qty));
      if (!p) return;
      setCart((prev) => {
        const idx = prev.findIndex((l) => l.productId === p.id);
        if (idx >= 0) return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + q } : l));
        return [...prev, { productId: p.id, name: p.name, unit: p.unit, qty: q }];
      });
      setProductQuery("");
      setQty(1);
      setTimeout(() => {
        productInputRef.current?.focus();
      }, 20);
    },
    [suggestions, qty]
  );

  const confirmBatch = useCallback(async () => {
    if (!dashboard || busy || !cart.length) return;
    const payload: Record<string, unknown> = {
      type: mode,
      lines: cart.map((l) => ({ productId: l.productId, qty: l.qty })),
    };
    if (mode === "LOAD") payload.toLocationId = toLocationId ?? centraleId;
    if (mode === "TRANSFER") {
      payload.fromLocationId = fromLocationId ?? centraleId;
      payload.toLocationId = toLocationId;
    }
    if (mode === "CONSUME") payload.fromLocationId = fromLocationId;

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/console/magazzino/moves/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setError({
          code: json?.error?.code ?? "ERROR",
          message: json?.error?.message ?? "Errore batch",
          requestId: json?.requestId,
        });
        return;
      }
      setCart([]);
      setToast("Ok");
      setTimeout(() => setToast(null), 2000);
      await fetchDashboard(locationId);
    } catch (e) {
      setError({ code: "NETWORK", message: e instanceof Error ? e.message : "Errore di rete" });
    } finally {
      setBusy(false);
    }
  }, [dashboard, busy, cart, mode, toLocationId, fromLocationId, centraleId, fetchDashboard, locationId]);

  const setQtyAt = useCallback((i: number, delta: number) => {
    setCart((prev) =>
      prev.map((l, idx) =>
        idx === i ? { ...l, qty: Math.max(1, l.qty + delta) } : l
      )
    );
  }, []);

  const removeAt = useCallback((i: number) => {
    setCart((prev) => prev.filter((_, idx) => idx !== i));
    setCartFocusedIndex((prev) => (prev > 0 ? prev - 1 : 0));
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCart([]);
        setProductQuery("");
        setQty(1);
        productInputRef.current?.focus();
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        confirmBatch();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [confirmBatch]);

  if (loading) {
    return (
      <div className="stack-lg">
        <h1 className="h1">Magazzino</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>Caricamento...</p>
      </div>
    );
  }

  const stock = dashboard?.stock ?? [];
  const recentMoves = dashboard?.recentMoves ?? [];

  return (
    <div className="stack-lg">
      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <h1 className="h1" style={{ margin: 0 }}>Magazzino</h1>
        <nav style={{ display: "flex", gap: 8, fontSize: 14 }}>
          <Link href="/console/app/magazzino" className="btn">Operazioni</Link>
          <Link href="/console/app/magazzino/catalogo" className="btn">Catalogo</Link>
          <Link href="/console/app/magazzino/fornitori" className="btn">Fornitori & Bolle</Link>
          <Link href="/console/app/magazzino/analytics" className="btn">Analytics</Link>
        </nav>
        <div style={{ display: "flex", gap: 4 }}>
          {(["LOAD", "TRANSFER", "CONSUME"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={"btn " + (mode === m ? "btn-primary" : "")}
              onClick={() => {
                setMode(m);
                setCart([]);
                setProductQuery("");
                setQty(1);
                setCartFocusedIndex(0);
                if (m === "LOAD") setToLocationId(centraleId);
                if (m === "TRANSFER") {
                  setFromLocationId(centraleId);
                  setToLocationId(bars[0]?.id ?? null);
                }
                if (m === "CONSUME") setFromLocationId(bars[0]?.id ?? null);
                setTimeout(() => productInputRef.current?.focus(), 0);
              }}
            >
              {m === "LOAD" ? "Carico" : m === "TRANSFER" ? "Trasferisci" : "Consumo"}
            </button>
          ))}
        </div>
        {(mode === "TRANSFER" || mode === "CONSUME") && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            {mode === "TRANSFER" && (
              <>
                <span style={{ opacity: 0.8 }}>Da</span>
                <select
                  className="input"
                  style={{ width: 140, padding: "4px 8px" }}
                  value={fromLocationId ?? ""}
                  onChange={(e) => setFromLocationId(e.target.value || null)}
                >
                  {warehouses.concat(bars).map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <span style={{ opacity: 0.8 }}>A</span>
                <select
                  className="input"
                  style={{ width: 140, padding: "4px 8px" }}
                  value={toLocationId ?? ""}
                  onChange={(e) => setToLocationId(e.target.value || null)}
                >
                  {bars.concat(warehouses).map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </>
            )}
            {mode === "CONSUME" && (
              <>
                <span style={{ opacity: 0.8 }}>Da</span>
                <select
                  className="input"
                  style={{ width: 140, padding: "4px 8px" }}
                  value={fromLocationId ?? ""}
                  onChange={(e) => setFromLocationId(e.target.value || null)}
                >
                  {bars.concat(warehouses).map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}
      </header>

      {toast && (
        <div
          style={{
            position: "fixed",
            top: 16,
            right: 16,
            padding: "8px 16px",
            background: "var(--success-bg, #0d3)",
            color: "var(--success, #000)",
            borderRadius: 8,
            fontWeight: 600,
            zIndex: 9999,
          }}
        >
          {toast}
        </div>
      )}

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: 8 }}>
          <span style={{ flex: 1 }}>{error.message}</span>
          <button type="button" className="btn" onClick={() => fetchDashboard(locationId)}>Riprova</button>
        </div>
      )}

      <div style={{ position: "relative", display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "1 1 320px" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <input
              ref={productInputRef}
              className="input"
              type="text"
              placeholder="Prodotto"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  addLine();
                }
              }}
              style={{ width: "100%" }}
              autoComplete="off"
            />
            {productQuery.trim() && suggestions.length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  right: 0,
                  marginTop: 4,
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  background: "var(--bg)",
                  maxHeight: 220,
                  overflowY: "auto",
                  zIndex: 10,
                  boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                }}
              >
                {suggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="btn"
                    style={{ width: "100%", justifyContent: "flex-start", padding: "8px 12px", fontSize: 14 }}
                    onClick={() => {
                      addLine({ product: p, qty: 1 });
                    }}
                  >
                    {p.name} <span style={{ opacity: 0.6, marginLeft: 6 }}>({p.unit})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            className="input"
            type="number"
            min={1}
            step={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); addLine(); }
            }}
            style={{ width: 64, textAlign: "right" }}
          />
        </div>
      </div>

      {cart.length > 0 && (
        <div style={{ border: "1px solid var(--line)", borderRadius: 8, overflow: "hidden", maxWidth: 520 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderBottom: "1px solid var(--line)", background: "var(--panel)" }}>
            <span style={{ fontWeight: 600 }}>{cart.length} righe</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setCart([])}>Svuota (Esc)</button>
              <button type="button" className="btn btn-primary" onClick={confirmBatch} disabled={busy}>
                {busy ? "..." : "Conferma (Ctrl+Enter)"}
              </button>
            </div>
          </div>
          <CartList
            lines={cart}
            focusedIndex={cartFocusedIndex}
            onQty={setQtyAt}
            onRemove={removeAt}
            onFocusRow={setCartFocusedIndex}
          />
        </div>
      )}

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn"
          style={{ padding: "6px 10px", fontSize: 13 }}
          onClick={() => setShowStock((v) => !v)}
        >
          {showStock ? "Nascondi stock" : "Mostra stock"}
        </button>
        <button
          type="button"
          className="btn"
          style={{ padding: "6px 10px", fontSize: 13 }}
          onClick={() => setShowMoves((v) => !v)}
        >
          {showMoves ? "Nascondi movimenti" : "Ultimi movimenti"}
        </button>
      </div>

      {(showStock || showMoves) && (
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          {showStock && (
            <div className="card panel" style={{ minWidth: 260 }}>
              <div className="card-body">
                <StockPanel stock={stock} />
              </div>
            </div>
          )}
          {showMoves && (
            <div className="card panel" style={{ minWidth: 260 }}>
              <div className="card-body">
                <MovesPanel moves={recentMoves} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
