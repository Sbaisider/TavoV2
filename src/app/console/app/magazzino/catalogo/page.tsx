"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";

type ApiError = { code?: string; message?: string; requestId?: string };
type Product = { id: string; name: string; unit: string; sku?: string | null; barcode?: string | null };

export default function CatalogoPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [importing, setImporting] = useState(false);
  const [importCsvBusy, setImportCsvBusy] = useState(false);
  const [importResult, setImportResult] = useState<{ created: number; skipped: number; aliasCreated: number; errors?: string[] } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const fetchProducts = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/console/magazzino/products");
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      setProducts((json.data?.products ?? []).map((p: { id: string; name: string; unit: string; sku?: string; barcode?: string }) => ({
        id: p.id,
        name: p.name,
        unit: p.unit,
        sku: p.sku ?? null,
        barcode: p.barcode ?? null,
      })));
    } else {
      setError({ code: json?.error?.code, message: json?.error?.message, requestId: json?.requestId });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await fetchProducts();
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [fetchProducts]);

  const handleImportPreset = async () => {
    setImporting(true);
    setError(null);
    try {
      const res = await fetch("/api/console/magazzino/catalog/import-preset", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        await fetchProducts();
      } else {
        setError({ code: json?.error?.code, message: json?.error?.message, requestId: json?.requestId });
      }
    } finally {
      setImporting(false);
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportCsvBusy(true);
    setImportResult(null);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/console/magazzino/catalog/import-csv", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        setImportResult(json.data);
        await fetchProducts();
      } else {
        setError({ code: json?.error?.code, message: json?.error?.message, requestId: json?.requestId });
      }
    } finally {
      setImportCsvBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="stack-lg">
        <h1 className="h1">Catalogo</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <h1 className="h1" style={{ margin: 0 }}>Catalogo</h1>
        <nav style={{ display: "flex", gap: 8, fontSize: 14 }}>
          <Link href="/console/app/magazzino" className="btn">Operazioni</Link>
          <Link href="/console/app/magazzino/catalogo" className="btn btn-primary">Catalogo</Link>
          <Link href="/console/app/magazzino/fornitori" className="btn">Fornitori & Bolle</Link>
          <Link href="/console/app/magazzino/analytics" className="btn">Analytics</Link>
        </nav>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" className="btn btn-primary" onClick={handleImportPreset} disabled={importing}>
            {importing ? "..." : "Importa preset"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            style={{ display: "none" }}
            onChange={handleImportCsv}
          />
          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={importCsvBusy}
          >
            {importCsvBusy ? "Import in corso..." : "Importa CSV"}
          </button>
        </div>
      </header>

      {importResult && (
        <div style={{ padding: "8px 12px", background: "var(--success-bg, #e8f5e9)", color: "var(--success, #2e7d32)", borderRadius: 8 }}>
          Importati: {importResult.created} creati, {importResult.skipped} già esistenti, {importResult.aliasCreated} alias. {importResult.errors?.length ? `Errori: ${importResult.errors.join("; ")}` : ""}
        </div>
      )}

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: 8 }}>
          <span style={{ flex: 1 }}>{error.message}</span>
          <button type="button" className="btn" onClick={() => fetchProducts()}>Riprova</button>
        </div>
      )}

      {products.length === 0 && !error ? (
        <div className="card panel">
          <div className="card-body">
            <p style={{ margin: 0 }}>Nessun prodotto. Clicca &quot;Importa preset&quot; per aggiungere il catalogo base.</p>
          </div>
        </div>
      ) : (
        <div className="card panel">
          <div className="card-body">
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <th style={{ textAlign: "left", padding: "8px" }}>Nome</th>
                  <th style={{ textAlign: "left", padding: "8px" }}>Unità</th>
                  <th style={{ textAlign: "left", padding: "8px" }}>SKU</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} style={{ borderBottom: "1px solid var(--line)" }}>
                    <td style={{ padding: "8px" }}>{p.name}</td>
                    <td style={{ padding: "8px" }}>{p.unit}</td>
                    <td style={{ padding: "8px" }}>{p.sku ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
