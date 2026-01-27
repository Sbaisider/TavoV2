// src/app/console/app/magazzino/page.tsx
/*
Pagina "Magazzino" - Modulo inventario con tabs: Prodotti, Giacenze, Movimenti
*/
"use client";

import { useEffect, useState } from "react";

type Tab = "products" | "stock" | "moves";

type Product = {
  id: string;
  sku: string | null;
  name: string;
  unit: "bottle" | "pcs" | "kg";
  category: string | null;
  barcode: string | null;
  active: boolean;
  createdAt: string | null;
};

type Location = {
  id: string;
  name: string;
  type: string;
  createdAt: string | null;
};

type StockBalance = {
  id: string;
  productId: string;
  locationId: string;
  qty: number;
  updatedAt: string | null;
  product: Product;
  location: Location;
};

type StockMove = {
  id: string;
  productId: string;
  fromLocationId: string | null;
  toLocationId: string | null;
  qty: number;
  reason: "load" | "adjust" | "transfer";
  note: string | null;
  createdAt: string | null;
  createdBy: { id: string; username: string } | null;
  product: { id: string; name: string; unit: string };
  fromLocation: { id: string; name: string } | null;
  toLocation: { id: string; name: string } | null;
};

export default function MagazzinoPage() {
  const [activeTab, setActiveTab] = useState<Tab>("products");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Products state
  const [products, setProducts] = useState<Product[]>([]);
  const [searchProducts, setSearchProducts] = useState("");
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState<Partial<Product>>({
    name: "",
    sku: "",
    unit: "pcs",
    category: "",
    barcode: "",
    active: true,
  });

  // Stock state
  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");

  // Moves state
  const [moves, setMoves] = useState<StockMove[]>([]);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveForm, setMoveForm] = useState({
    productId: "",
    fromLocationId: "",
    toLocationId: "",
    qty: 1,
    reason: "load" as "load" | "adjust" | "transfer",
    note: "",
  });

  useEffect(() => {
    initMagazzino();
  }, []);

  useEffect(() => {
    if (activeTab === "products") {
      loadProducts();
    } else if (activeTab === "stock") {
      loadLocations();
      loadBalances();
    } else if (activeTab === "moves") {
      loadMoves();
    }
  }, [activeTab, selectedLocationId]);

  async function initMagazzino() {
    try {
      await fetch("/api/console/magazzino/init", { method: "POST" });
    } catch (e) {
      // Ignora errori di init
    }
    setLoading(false);
  }

  async function loadProducts() {
    try {
      const url = searchProducts
        ? `/api/console/magazzino/products?search=${encodeURIComponent(searchProducts)}`
        : "/api/console/magazzino/products";
      const res = await fetch(url);
      const json = await res.json();
      if (res.ok && json.ok) {
        setProducts(json.data.products || []);
      } else {
        setError(json.error?.message || "Errore nel caricamento prodotti");
      }
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    }
  }

  async function loadLocations() {
    try {
      const res = await fetch("/api/console/magazzino/locations");
      const json = await res.json();
      if (res.ok && json.ok) {
        setLocations(json.data.locations || []);
        if (json.data.locations.length > 0 && !selectedLocationId) {
          setSelectedLocationId(json.data.locations[0].id);
        }
      }
    } catch (e) {
      console.error("Errore caricamento location:", e);
    }
  }

  async function loadBalances() {
    try {
      const url = selectedLocationId
        ? `/api/console/magazzino/stock?locationId=${selectedLocationId}`
        : "/api/console/magazzino/stock";
      const res = await fetch(url);
      const json = await res.json();
      if (res.ok && json.ok) {
        setBalances(json.data.balances || []);
      }
    } catch (e: any) {
      setError(e.message || "Errore nel caricamento giacenze");
    }
  }

  async function loadMoves() {
    try {
      const res = await fetch("/api/console/magazzino/moves/list?limit=50");
      const json = await res.json();
      if (res.ok && json.ok) {
        setMoves(json.data.moves || []);
      }
    } catch (e: any) {
      setError(e.message || "Errore nel caricamento movimenti");
    }
  }

  async function saveProduct() {
    setError(null);
    setSuccess(null);

    try {
      const url = editingProductId
        ? `/api/console/magazzino/products/${editingProductId}`
        : "/api/console/magazzino/products";
      const method = editingProductId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productForm),
      });

      const json = await res.json();

      if (res.ok && json.ok) {
        setSuccess(editingProductId ? "Prodotto aggiornato" : "Prodotto creato");
        setShowProductModal(false);
        setEditingProductId(null);
        setProductForm({
          name: "",
          sku: "",
          unit: "pcs",
          category: "",
          barcode: "",
          active: true,
        });
        loadProducts();
      } else {
        setError(json.error?.message || "Errore nel salvataggio");
      }
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    }
  }

  async function createMove() {
    setError(null);
    setSuccess(null);

    try {
      const payload: any = {
        productId: moveForm.productId,
        qty: moveForm.qty,
        reason: moveForm.reason,
        note: moveForm.note || null,
      };

      if (moveForm.reason === "load") {
        payload.toLocationId = moveForm.toLocationId;
      } else if (moveForm.reason === "transfer") {
        payload.fromLocationId = moveForm.fromLocationId;
        payload.toLocationId = moveForm.toLocationId;
      } else if (moveForm.reason === "adjust") {
        if (moveForm.fromLocationId) {
          payload.fromLocationId = moveForm.fromLocationId;
        } else {
          payload.toLocationId = moveForm.toLocationId;
        }
      }

      const res = await fetch("/api/console/magazzino/moves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();

      if (res.ok && json.ok) {
        setSuccess("Movimento creato");
        setShowMoveModal(false);
        setMoveForm({
          productId: "",
          fromLocationId: "",
          toLocationId: "",
          qty: 1,
          reason: "load",
          note: "",
        });
        loadMoves();
        loadBalances();
      } else {
        setError(json.error?.message || "Errore nella creazione del movimento");
      }
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    }
  }

  function editProduct(product: Product) {
    setEditingProductId(product.id);
    setProductForm({
      name: product.name,
      sku: product.sku || "",
      unit: product.unit,
      category: product.category || "",
      barcode: product.barcode || "",
      active: product.active,
    });
    setShowProductModal(true);
  }

  function getReasonLabel(reason: string) {
    switch (reason) {
      case "load":
        return "Carico";
      case "adjust":
        return "Rettifica";
      case "transfer":
        return "Trasferimento";
      default:
        return reason;
    }
  }

  if (loading) {
    return (
      <div className="stack-lg">
        <header className="stack-sm">
          <h1 className="h1">Magazzino</h1>
        </header>
        <p className="helper">Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header className="stack-sm">
        <h1 className="h1">Magazzino</h1>
        <p className="lead" style={{ maxWidth: 720 }}>
          Gestisci prodotti, giacenze e movimenti di magazzino.
        </p>
      </header>

      {error && (
        <div className="card panel" style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger)" }}>
          <div className="card-body">
            <p style={{ margin: 0 }}>{error}</p>
          </div>
        </div>
      )}

      {success && (
        <div className="card panel" style={{ backgroundColor: "var(--success-bg)", color: "var(--success)" }}>
          <div className="card-body">
            <p style={{ margin: 0 }}>{success}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          gap: 8,
          borderBottom: "2px solid var(--line)",
          marginBottom: 24,
        }}
      >
        <button
          onClick={() => setActiveTab("products")}
          style={{
            padding: "12px 24px",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            borderBottom: activeTab === "products" ? "2px solid var(--accent)" : "2px solid transparent",
            marginBottom: -2,
            fontWeight: activeTab === "products" ? 600 : 400,
          }}
        >
          Prodotti
        </button>
        <button
          onClick={() => setActiveTab("stock")}
          style={{
            padding: "12px 24px",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            borderBottom: activeTab === "stock" ? "2px solid var(--accent)" : "2px solid transparent",
            marginBottom: -2,
            fontWeight: activeTab === "stock" ? 600 : 400,
          }}
        >
          Giacenze
        </button>
        <button
          onClick={() => setActiveTab("moves")}
          style={{
            padding: "12px 24px",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            borderBottom: activeTab === "moves" ? "2px solid var(--accent)" : "2px solid transparent",
            marginBottom: -2,
            fontWeight: activeTab === "moves" ? 600 : 400,
          }}
        >
          Movimenti
        </button>
      </div>

      {/* Tab: Prodotti */}
      {activeTab === "products" && (
        <div className="stack-md">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              placeholder="Cerca prodotti..."
              value={searchProducts}
              onChange={(e) => setSearchProducts(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadProducts()}
              style={{ flex: 1, minWidth: 200 }}
              className="input"
            />
            <button onClick={loadProducts} className="btn">
              Cerca
            </button>
            <button
              onClick={() => {
                setEditingProductId(null);
                setProductForm({
                  name: "",
                  sku: "",
                  unit: "pcs",
                  category: "",
                  barcode: "",
                  active: true,
                });
                setShowProductModal(true);
              }}
              className="btn btn-primary"
            >
              + Nuovo prodotto
            </button>
          </div>

          {products.length === 0 ? (
            <div className="card panel">
              <div className="card-body">
                <p className="helper">Nessun prodotto trovato.</p>
              </div>
            </div>
          ) : (
            <div className="card panel">
              <div className="card-body">
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--line)" }}>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Nome</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>SKU</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Unità</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Categoria</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Stato</th>
                      <th style={{ textAlign: "right", padding: "8px 12px" }}>Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "8px 12px" }}>{p.name}</td>
                        <td style={{ padding: "8px 12px" }}>{p.sku || "—"}</td>
                        <td style={{ padding: "8px 12px" }}>{p.unit}</td>
                        <td style={{ padding: "8px 12px" }}>{p.category || "—"}</td>
                        <td style={{ padding: "8px 12px" }}>
                          <span className={p.active ? "badge badge-success" : "badge"}>
                            {p.active ? "Attivo" : "Disattivo"}
                          </span>
                        </td>
                        <td style={{ padding: "8px 12px", textAlign: "right" }}>
                          <button onClick={() => editProduct(p)} className="btn" style={{ fontSize: 14 }}>
                            Modifica
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Giacenze */}
      {activeTab === "stock" && (
        <div className="stack-md">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <select
              value={selectedLocationId}
              onChange={(e) => setSelectedLocationId(e.target.value)}
              className="input"
              style={{ minWidth: 200 }}
            >
              <option value="">Tutte le location</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
            <button onClick={loadBalances} className="btn">
              Aggiorna
            </button>
          </div>

          {balances.length === 0 ? (
            <div className="card panel">
              <div className="card-body">
                <p className="helper">Nessuna giacenza trovata.</p>
              </div>
            </div>
          ) : (
            <div className="card panel">
              <div className="card-body">
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--line)" }}>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Prodotto</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Location</th>
                      <th style={{ textAlign: "right", padding: "8px 12px" }}>Quantità</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Unità</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Aggiornato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {balances.map((b) => (
                      <tr key={b.id} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "8px 12px" }}>{b.product.name}</td>
                        <td style={{ padding: "8px 12px" }}>{b.location.name}</td>
                        <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600 }}>
                          {b.qty.toFixed(2)}
                        </td>
                        <td style={{ padding: "8px 12px" }}>{b.product.unit}</td>
                        <td style={{ padding: "8px 12px" }}>
                          {b.updatedAt ? new Date(b.updatedAt).toLocaleString("it-IT") : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Movimenti */}
      {activeTab === "moves" && (
        <div className="stack-md">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <h2 className="h4" style={{ margin: 0 }}>Ultimi movimenti</h2>
            <button
              onClick={() => {
                setMoveForm({
                  productId: "",
                  fromLocationId: "",
                  toLocationId: "",
                  qty: 1,
                  reason: "load",
                  note: "",
                });
                setShowMoveModal(true);
              }}
              className="btn btn-primary"
            >
              + Nuovo movimento
            </button>
          </div>

          {moves.length === 0 ? (
            <div className="card panel">
              <div className="card-body">
                <p className="helper">Nessun movimento trovato.</p>
              </div>
            </div>
          ) : (
            <div className="card panel">
              <div className="card-body">
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid var(--line)" }}>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Data</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Prodotto</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Tipo</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Da</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>A</th>
                      <th style={{ textAlign: "right", padding: "8px 12px" }}>Quantità</th>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Utente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moves.map((m) => (
                      <tr key={m.id} style={{ borderBottom: "1px solid var(--line)" }}>
                        <td style={{ padding: "8px 12px" }}>
                          {m.createdAt ? new Date(m.createdAt).toLocaleString("it-IT") : "—"}
                        </td>
                        <td style={{ padding: "8px 12px" }}>{m.product.name}</td>
                        <td style={{ padding: "8px 12px" }}>{getReasonLabel(m.reason)}</td>
                        <td style={{ padding: "8px 12px" }}>{m.fromLocation?.name || "—"}</td>
                        <td style={{ padding: "8px 12px" }}>{m.toLocation?.name || "—"}</td>
                        <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600 }}>
                          {m.qty} {m.product.unit}
                        </td>
                        <td style={{ padding: "8px 12px" }}>{m.createdBy?.username || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Prodotto */}
      {showProductModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={() => setShowProductModal(false)}
        >
          <div
            className="card panel"
            style={{ maxWidth: 500, width: "90%", maxHeight: "90vh", overflow: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-body stack-md">
              <h3 className="h4">{editingProductId ? "Modifica prodotto" : "Nuovo prodotto"}</h3>

              <div className="stack-sm">
                <label className="label">Nome prodotto *</label>
                <input
                  type="text"
                  value={productForm.name || ""}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                  className="input"
                  required
                />
              </div>

              <div className="stack-sm">
                <label className="label">SKU</label>
                <input
                  type="text"
                  value={productForm.sku || ""}
                  onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                  className="input"
                />
              </div>

              <div className="stack-sm">
                <label className="label">Unità di misura *</label>
                <select
                  value={productForm.unit || "pcs"}
                  onChange={(e) => setProductForm({ ...productForm, unit: e.target.value as any })}
                  className="input"
                >
                  <option value="bottle">Bottiglia</option>
                  <option value="pcs">Pezzi</option>
                  <option value="kg">Chilogrammi</option>
                </select>
              </div>

              <div className="stack-sm">
                <label className="label">Categoria</label>
                <input
                  type="text"
                  value={productForm.category || ""}
                  onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                  className="input"
                />
              </div>

              <div className="stack-sm">
                <label className="label">Barcode</label>
                <input
                  type="text"
                  value={productForm.barcode || ""}
                  onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })}
                  className="input"
                />
              </div>

              <div className="stack-sm">
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={productForm.active !== false}
                    onChange={(e) => setProductForm({ ...productForm, active: e.target.checked })}
                  />
                  <span>Prodotto attivo</span>
                </label>
              </div>

              <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
                <button onClick={() => setShowProductModal(false)} className="btn">
                  Annulla
                </button>
                <button onClick={saveProduct} className="btn btn-primary" disabled={!productForm.name}>
                  {editingProductId ? "Salva modifiche" : "Crea prodotto"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Movimento */}
      {showMoveModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
          onClick={() => setShowMoveModal(false)}
        >
          <div
            className="card panel"
            style={{ maxWidth: 500, width: "90%", maxHeight: "90vh", overflow: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-body stack-md">
              <h3 className="h4">Nuovo movimento</h3>

              <div className="stack-sm">
                <label className="label">Tipo movimento *</label>
                <select
                  value={moveForm.reason}
                  onChange={(e) =>
                    setMoveForm({
                      ...moveForm,
                      reason: e.target.value as any,
                      fromLocationId: "",
                      toLocationId: "",
                    })
                  }
                  className="input"
                >
                  <option value="load">Carico</option>
                  <option value="adjust">Rettifica</option>
                  <option value="transfer">Trasferimento</option>
                </select>
              </div>

              <div className="stack-sm">
                <label className="label">Prodotto *</label>
                <select
                  value={moveForm.productId}
                  onChange={(e) => setMoveForm({ ...moveForm, productId: e.target.value })}
                  className="input"
                  required
                >
                  <option value="">Seleziona prodotto</option>
                  {products
                    .filter((p) => p.active)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.unit})
                      </option>
                    ))}
                </select>
              </div>

              {(moveForm.reason === "transfer" || moveForm.reason === "adjust") && (
                <div className="stack-sm">
                  <label className="label">Da location</label>
                  <select
                    value={moveForm.fromLocationId}
                    onChange={(e) => setMoveForm({ ...moveForm, fromLocationId: e.target.value })}
                    className="input"
                  >
                    <option value="">Seleziona location</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(moveForm.reason === "load" || moveForm.reason === "transfer" || (moveForm.reason === "adjust" && !moveForm.fromLocationId)) && (
                <div className="stack-sm">
                  <label className="label">A location *</label>
                  <select
                    value={moveForm.toLocationId}
                    onChange={(e) => setMoveForm({ ...moveForm, toLocationId: e.target.value })}
                    className="input"
                    required
                  >
                    <option value="">Seleziona location</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="stack-sm">
                <label className="label">Quantità *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={moveForm.qty}
                  onChange={(e) => setMoveForm({ ...moveForm, qty: parseFloat(e.target.value) || 0 })}
                  className="input"
                  required
                />
              </div>

              <div className="stack-sm">
                <label className="label">Note</label>
                <textarea
                  value={moveForm.note}
                  onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })}
                  className="input"
                  rows={3}
                />
              </div>

              <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
                <button onClick={() => setShowMoveModal(false)} className="btn">
                  Annulla
                </button>
                <button
                  onClick={createMove}
                  className="btn btn-primary"
                  disabled={
                    !moveForm.productId ||
                    !moveForm.qty ||
                    (moveForm.reason === "load" && !moveForm.toLocationId) ||
                    (moveForm.reason === "transfer" && (!moveForm.fromLocationId || !moveForm.toLocationId)) ||
                    (moveForm.reason === "adjust" && !moveForm.fromLocationId && !moveForm.toLocationId)
                  }
                >
                  Crea movimento
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
