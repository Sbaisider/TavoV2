// src/app/console/app/bars/page.tsx
"use client";

import { useEffect, useState, useCallback, useRef } from "react";

type Bar = {
  id: string;
  name: string;
  type: string;
  active: boolean;
  createdAt: string | null;
};

type Product = {
  id: string;
  name: string;
  unit: string;
};

type ApiError = {
  code?: string;
  message?: string;
  requestId?: string;
};

export default function BarsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [bars, setBars] = useState<Bar[]>([]);
  const [selectedBarId, setSelectedBarId] = useState<string | null>(null);
  const [assortmentProductIds, setAssortmentProductIds] = useState<Set<string>>(new Set());
  const [savedAssortmentIds, setSavedAssortmentIds] = useState<Set<string>>(new Set());
  const [assortmentLoading, setAssortmentLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createBarName, setCreateBarName] = useState("");
  const [creating, setCreating] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productSearchResults, setProductSearchResults] = useState<Product[]>([]);
  const [productSearchLoading, setProductSearchLoading] = useState(false);
  const searchCacheRef = useRef<Record<string, Product[]>>({});
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadBars = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const url = new URL("/api/console/bars", window.location.origin);
      if (includeInactive) url.searchParams.set("includeInactive", "true");
      const res = await fetch(url.toString());
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok && Array.isArray(json.data?.bars)) {
        const list = json.data.bars as Bar[];
        setBars(list);
        if (list.length > 0 && !selectedBarId) {
          setSelectedBarId(list[0].id);
        }
      } else {
        setError({
          code: json?.error?.code ?? "ERROR",
          message: json?.error?.message ?? "Errore caricamento bar",
          requestId: json?.requestId,
        });
      }
    } catch (e) {
      setError({
        code: "NETWORK",
        message: e instanceof Error ? e.message : "Errore di rete",
      });
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    loadBars();
  }, [loadBars]);

  useEffect(() => {
    if (bars.length > 0 && selectedBarId && !bars.some((b) => b.id === selectedBarId)) {
      setSelectedBarId(bars[0].id);
    }
  }, [bars, selectedBarId]);

  const loadAssortment = useCallback(async (barId: string) => {
    setAssortmentLoading(true);
    try {
      const res = await fetch(`/api/console/bars/${barId}/assortment`);
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok && Array.isArray(json.data?.productIds)) {
        const ids = json.data.productIds as string[];
        setAssortmentProductIds(new Set(ids));
        setSavedAssortmentIds(new Set(ids));
      }
    } catch {
      setAssortmentProductIds(new Set());
      setSavedAssortmentIds(new Set());
    } finally {
      setAssortmentLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedBarId) {
      setAssortmentProductIds(new Set());
      setSavedAssortmentIds(new Set());
      return;
    }
    loadAssortment(selectedBarId);
  }, [selectedBarId, loadAssortment]);

  const searchProducts = useCallback(async (q: string) => {
    const key = q.trim().toLowerCase();
    if (searchCacheRef.current[key]) {
      setProductSearchResults(searchCacheRef.current[key]);
      return;
    }
    setProductSearchLoading(true);
    try {
      const url = new URL("/api/console/magazzino/products/search", window.location.origin);
      url.searchParams.set("q", q.trim());
      url.searchParams.set("limit", "50");
      const res = await fetch(url.toString());
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok && Array.isArray(json.data?.products)) {
        const list = (json.data.products as Product[]).slice(0, 50);
        searchCacheRef.current[key] = list;
        setProductSearchResults(list);
      } else {
        setProductSearchResults([]);
      }
    } catch {
      setProductSearchResults([]);
    } finally {
      setProductSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (!selectedBarId) return;
    const t = setTimeout(() => {
      searchProducts(productSearch);
    }, 250);
    searchDebounceRef.current = t;
    return () => {
      if (t) clearTimeout(t);
    };
  }, [productSearch, selectedBarId, searchProducts]);

  const assortmentModified =
    savedAssortmentIds.size !== assortmentProductIds.size ||
    [...assortmentProductIds].some((id) => !savedAssortmentIds.has(id)) ||
    [...savedAssortmentIds].some((id) => !assortmentProductIds.has(id));

  const toggleProduct = (productId: string) => {
    setAssortmentProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setAssortmentProductIds((prev) => {
      const next = new Set(prev);
      productSearchResults.forEach((p) => next.add(p.id));
      return next;
    });
  };

  const deselectAllFiltered = () => {
    setAssortmentProductIds((prev) => {
      const next = new Set(prev);
      productSearchResults.forEach((p) => next.delete(p.id));
      return next;
    });
  };

  const saveAssortment = async () => {
    if (!selectedBarId || !assortmentModified) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/console/bars/${selectedBarId}/assortment`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: Array.from(assortmentProductIds) }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        setSavedAssortmentIds(new Set(assortmentProductIds));
        setSuccess("Assortimento salvato.");
      } else {
        setError({
          code: json?.error?.code ?? "ERROR",
          message: json?.error?.message ?? "Errore salvataggio",
          requestId: json?.requestId,
        });
      }
    } catch (e) {
      setError({
        code: "NETWORK",
        message: e instanceof Error ? e.message : "Errore di rete",
      });
    } finally {
      setSaving(false);
    }
  };

  const createBar = async () => {
    const name = createBarName.trim();
    if (!name) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/console/bars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok && json.data?.bar) {
        const newBar = json.data.bar as Bar;
        await loadBars();
        setSelectedBarId(newBar.id);
        setCreateBarName("");
        setShowCreateForm(false);
        setSuccess("Bar creato.");
      } else {
        setError({
          code: json?.error?.code ?? "ERROR",
          message: json?.error?.message ?? "Errore creazione bar",
          requestId: json?.requestId,
        });
      }
    } catch (e) {
      setError({
        code: "NETWORK",
        message: e instanceof Error ? e.message : "Errore di rete",
      });
    } finally {
      setCreating(false);
    }
  };

  const updateBar = async (barId: string, data: { name?: string; active?: boolean }) => {
    setError(null);
    try {
      const res = await fetch(`/api/console/bars/${barId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        await loadBars();
        setSuccess("Bar aggiornato.");
        setEditingName(null);
        setNewName("");
      } else {
        setError({
          code: json?.error?.code ?? "ERROR",
          message: json?.error?.message ?? "Errore aggiornamento",
          requestId: json?.requestId,
        });
      }
    } catch (e) {
      setError({
        code: "NETWORK",
        message: e instanceof Error ? e.message : "Errore di rete",
      });
    }
  };

  const selectedBar = bars.find((b) => b.id === selectedBarId);

  return (
    <div className="stack-lg">
      <header className="stack-sm">
        <h1 className="h1">Bar Manager</h1>
        <p className="lead" style={{ maxWidth: 720 }}>
          Gestisci i bar e l’assortimento prodotti. Solo i prodotti in assortimento sono utilizzabili per trasferimenti e consumi verso quel bar.
        </p>
      </header>

      {error && (
        <div className="card panel" style={{ backgroundColor: "var(--danger-bg)", color: "var(--danger)" }}>
          <div className="card-body">
            <p style={{ margin: 0, fontWeight: 600 }}>{error.message}</p>
            {(error.code || error.requestId) && (
              <p style={{ margin: "6px 0 0 0", fontSize: 12, opacity: 0.9 }}>
                {error.code && <span>{error.code}</span>}
                {error.requestId && <span style={{ marginLeft: 8 }}>requestId: {error.requestId}</span>}
              </p>
            )}
            <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => { setError(null); loadBars(); }}>
              Riprova
            </button>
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

      <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", gap: 24, alignItems: "start", minHeight: 400 }}>
        {/* Colonna sinistra: lista bar + Nuovo bar */}
        <div className="card panel" style={{ width: 320 }}>
          <div className="card-body stack-md">
            <h2 className="h4" style={{ margin: 0 }}>Bar</h2>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
              Mostra inattivi
            </label>

            {loading ? (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {[1, 2, 3].map((i) => (
                  <li key={i} style={{ padding: "10px 12px", borderBottom: "1px solid var(--line)" }}>
                    <span style={{ display: "block", height: 18, width: "70%", backgroundColor: "var(--line)", borderRadius: 4 }} />
                  </li>
                ))}
              </ul>
            ) : error && bars.length === 0 ? (
              <div style={{ padding: 16, textAlign: "center", border: "1px dashed var(--line)", borderRadius: 8 }}>
                <p className="helper" style={{ margin: 0 }}>Errore nel caricamento. Usa &quot;Riprova&quot; sopra.</p>
              </div>
            ) : bars.length === 0 ? (
              <div style={{ padding: 24, textAlign: "center", border: "1px dashed var(--line)", borderRadius: 8 }}>
                <p className="helper" style={{ margin: 0 }}>Nessun bar.</p>
                <button type="button" className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => setShowCreateForm(true)}>
                  Crea il primo bar
                </button>
              </div>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {bars.map((b) => (
                  <li key={b.id} style={{ marginBottom: 4 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 12px",
                        borderRadius: 8,
                        backgroundColor: selectedBarId === b.id ? "var(--surface-elevated)" : "transparent",
                      }}
                    >
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, justifyContent: "flex-start", textAlign: "left", fontWeight: selectedBarId === b.id ? 600 : 400 }}
                        onClick={() => setSelectedBarId(b.id)}
                      >
                        {editingName === b.id ? (
                          <input
                            className="input"
                            style={{ width: "100%", padding: 4 }}
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") updateBar(b.id, { name: newName }); if (e.key === "Escape") { setEditingName(null); setNewName(""); } }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <span style={{ opacity: b.active ? 1 : 0.6 }}>{b.name}</span>
                        )}
                      </button>
                      {editingName === b.id ? (
                        <>
                          <button type="button" className="btn btn-primary" style={{ padding: "4px 8px" }} onClick={() => updateBar(b.id, { name: newName })}>Salva</button>
                          <button type="button" className="btn" style={{ padding: "4px 8px" }} onClick={() => { setEditingName(null); setNewName(""); }}>Annulla</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="btn" style={{ padding: "4px 8px" }} onClick={(e) => { e.stopPropagation(); setEditingName(b.id); setNewName(b.name); }} title="Rinomina">✏️</button>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: "4px 8px" }}
                            onClick={(e) => { e.stopPropagation(); updateBar(b.id, { active: !b.active }); }}
                            title={b.active ? "Disattiva" : "Attiva"}
                          >
                            {b.active ? "🔴" : "🟢"}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {!loading && (
              <>
                {showCreateForm ? (
                  <div style={{ marginTop: 12, padding: 12, border: "1px solid var(--line)", borderRadius: 8 }}>
                    <input
                      className="input"
                      placeholder="Nome bar"
                      value={createBarName}
                      onChange={(e) => setCreateBarName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") createBar(); if (e.key === "Escape") { setShowCreateForm(false); setCreateBarName(""); } }}
                      style={{ width: "100%", marginBottom: 8 }}
                      autoFocus
                    />
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className="btn btn-primary" onClick={createBar} disabled={!createBarName.trim() || creating}>
                        {creating ? "Creazione..." : "Crea"}
                      </button>
                      <button type="button" className="btn" onClick={() => { setShowCreateForm(false); setCreateBarName(""); }} disabled={creating}>Annulla</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="btn btn-primary" style={{ marginTop: 12, width: "100%" }} onClick={() => setShowCreateForm(true)}>
                    Nuovo bar
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Colonna destra: assortimento */}
        <div className="card panel">
          <div className="card-body stack-md">
            {!selectedBarId ? (
              <p className="helper">Seleziona un bar a sinistra o creane uno.</p>
            ) : selectedBar ? (
              <>
                <h2 className="h4" style={{ margin: 0 }}>Assortimento: {selectedBar.name}</h2>
                {assortmentLoading ? (
                  <div style={{ padding: 24 }}>
                    <span style={{ display: "block", height: 20, width: "40%", backgroundColor: "var(--line)", borderRadius: 4, marginBottom: 12 }} />
                    <span style={{ display: "block", height: 200, width: "100%", backgroundColor: "var(--line)", borderRadius: 8 }} />
                  </div>
                ) : (
                  <>
                    <p className="helper" style={{ margin: 0 }}>{assortmentProductIds.size} prodotti in assortimento</p>
                    <input
                      className="input"
                      placeholder="Cerca prodotto..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      style={{ maxWidth: 320 }}
                    />
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" className="btn" onClick={selectAllFiltered}>Seleziona tutti (filtrati)</button>
                      <button type="button" className="btn" onClick={deselectAllFiltered}>Deseleziona tutti (filtrati)</button>
                    </div>
                    <div style={{ maxHeight: 340, overflowY: "auto", border: "1px solid var(--line)", borderRadius: 8, padding: 8 }}>
                      {productSearchLoading && productSearch.trim() ? (
                        <p className="helper">Ricerca...</p>
                      ) : productSearchResults.length === 0 ? (
                        <p className="helper">Digita per cercare prodotti.</p>
                      ) : (
                        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                          {productSearchResults.map((p) => (
                            <li key={p.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                              <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                                <input type="checkbox" checked={assortmentProductIds.has(p.id)} onChange={() => toggleProduct(p.id)} />
                                <span style={{ flex: 1 }}>{p.name}</span>
                                <span className="helper" style={{ fontSize: 12 }}>{p.unit}</span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={saveAssortment}
                        disabled={saving || !assortmentModified}
                      >
                        {saving ? "Salvataggio..." : "Salva assortimento"}
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <p className="helper">Bar non trovato.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
