"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";

type Supplier = { id: string; name: string };
type ProductHit = { id: string; name: string; unit?: string | null };
type LineRow = { productId: string; productName: string; qty: number; unitCostEuros: string; refundPct: number };

const emptyLine: LineRow = { productId: "", productName: "", qty: 1, unitCostEuros: "", refundPct: 0 };

export default function NuovoDocumentoPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);

  const [supplierId, setSupplierId] = useState("");
  const [docType, setDocType] = useState<"BOLLA" | "FATTURA">("FATTURA");
  const [docNumber, setDocNumber] = useState("");
  const [docDate, setDocDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState<LineRow[]>([{ ...emptyLine }]);

  const fetchSuppliers = useCallback(async () => {
    const res = await fetch("/api/console/suppliers");
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) setSuppliers(json.data?.suppliers ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await fetchSuppliers();
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [fetchSuppliers]);

  const addLine = () => setLines((prev) => [...prev, { ...emptyLine }]);
  const removeLine = (index: number) => setLines((prev) => prev.filter((_, i) => i !== index));
  const updateLine = (index: number, patch: Partial<LineRow>) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!supplierId || !docNumber.trim() || !docDate) {
      setError("Compila fornitore, numero e data.");
      return;
    }
    const parsedLines = lines
      .map((l) => {
        const qty = Math.floor(Number(l.qty));
        const unitCostCents = Math.round(parseFloat(l.unitCostEuros || "0") * 100);
        if (!l.productId || qty < 1) return null;
        return { productId: l.productId, qty, unitCostCents, refundPct: Math.min(100, Math.max(0, Number(l.refundPct) || 0)) };
      })
      .filter(Boolean) as { productId: string; qty: number; unitCostCents: number; refundPct: number }[];
    if (parsedLines.length === 0) {
      setError("Aggiungi almeno una riga con prodotto e quantità.");
      return;
    }
    setSubmitBusy(true);
    try {
      const res = await fetch("/api/console/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId,
          docType,
          docNumber: docNumber.trim(),
          docDate,
          lines: parsedLines,
          createStockMoves: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        window.location.href = "/console/app/magazzino/fornitori?created=1";
        return;
      }
      setError(json?.error?.message ?? "Errore creazione documento");
    } finally {
      setSubmitBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="stack-lg">
        <h1 className="h1">Nuovo documento</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <h1 className="h1" style={{ margin: 0 }}>Nuovo documento d’acquisto</h1>
        <nav style={{ display: "flex", gap: 8, fontSize: 14 }}>
          <Link href="/console/app/magazzino/fornitori" className="btn">← Fornitori & Bolle</Link>
        </nav>
      </header>

      {error && (
        <div style={{ padding: "8px 12px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: 8 }}>{error}</div>
      )}

      <form onSubmit={submit} className="card panel">
        <div className="card-body stack-lg">
          <h2 className="h5" style={{ marginTop: 0 }}>Documento</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Fornitore *</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="form-control"
                required
              >
                <option value="">Seleziona fornitore</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Tipo</label>
              <select value={docType} onChange={(e) => setDocType(e.target.value as "BOLLA" | "FATTURA")} className="form-control">
                <option value="BOLLA">Bolla</option>
                <option value="FATTURA">Fattura</option>
              </select>
            </div>
            <div>
              <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Numero documento *</label>
              <input type="text" value={docNumber} onChange={(e) => setDocNumber(e.target.value)} className="form-control" placeholder="es. F2024-001" required />
            </div>
            <div>
              <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Data documento *</label>
              <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="form-control" required />
            </div>
          </div>

          <h2 className="h5" style={{ marginTop: 16 }}>Righe</h2>
          <p style={{ margin: 0, fontSize: 14, opacity: 0.8 }}>Clicca &quot;Crea e applica a stock&quot; per registrare il documento e generare i movimenti di carico.</p>
          <div className="stack-md">
            {lines.map((line, index) => (
              <LineRowInput
                key={index}
                line={line}
                onChange={(patch) => updateLine(index, patch)}
                onRemove={() => removeLine(index)}
                canRemove={lines.length > 1}
              />
            ))}
            <button type="button" className="btn" onClick={addLine}>+ Aggiungi riga</button>
          </div>

          <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
            <button type="submit" className="btn btn-primary" disabled={submitBusy}>
              {submitBusy ? "Salvataggio..." : "Crea e applica a stock"}
            </button>
            <Link href="/console/app/magazzino/fornitori" className="btn">Annulla</Link>
          </div>
        </div>
      </form>
    </div>
  );
}

function LineRowInput({
  line,
  onChange,
  onRemove,
  canRemove,
}: {
  line: LineRow;
  onChange: (patch: Partial<LineRow>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ProductHit[]>([]);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim()) {
      setHits([]);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const res = await fetch(`/api/console/magazzino/products/search?q=${encodeURIComponent(query)}&limit=10`);
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) setHits(json.data?.products ?? []);
      else setHits([]);
      debounceRef.current = null;
    }, 200);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  const selectProduct = (p: ProductHit) => {
    onChange({ productId: p.id, productName: p.name });
    setQuery("");
    setOpen(false);
  };

  return (
    <div ref={containerRef} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
      <div style={{ flex: "1 1 200px", minWidth: 180 }}>
        <label style={{ display: "block", marginBottom: 4, fontSize: 13 }}>Prodotto</label>
        <input
          type="text"
          value={line.productId ? line.productName : query}
          onChange={(e) => {
            const v = e.target.value;
            setQuery(v);
            if (line.productId && v !== line.productName) onChange({ productId: "", productName: "" });
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="form-control"
          placeholder="Cerca prodotto..."
        />
        {open && (query || !line.productId) && (
          <ul style={{ listStyle: "none", margin: 4, padding: 0, background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 6, maxHeight: 160, overflow: "auto" }}>
            {hits.map((p) => (
              <li key={p.id}>
                <button type="button" className="btn" style={{ width: "100%", textAlign: "left", justifyContent: "flex-start" }} onClick={() => selectProduct(p)}>
                  {p.name} {p.unit ? `(${p.unit})` : ""}
                </button>
              </li>
            ))}
            {query && hits.length === 0 && <li style={{ padding: 8, fontSize: 13, opacity: 0.8 }}>Nessun risultato</li>}
          </ul>
        )}
      </div>
      <div style={{ width: 80 }}>
        <label style={{ display: "block", marginBottom: 4, fontSize: 13 }}>Q.tà</label>
        <input type="number" min={1} value={line.qty} onChange={(e) => onChange({ qty: Math.max(1, parseInt(e.target.value, 10) || 1) })} className="form-control" />
      </div>
      <div style={{ width: 100 }}>
        <label style={{ display: "block", marginBottom: 4, fontSize: 13 }}>€/unità</label>
        <input type="number" step="0.01" min="0" value={line.unitCostEuros} onChange={(e) => onChange({ unitCostEuros: e.target.value })} className="form-control" placeholder="0.00" />
      </div>
      <div style={{ width: 80 }}>
        <label style={{ display: "block", marginBottom: 4, fontSize: 13 }}>Rimb.%</label>
        <input type="number" min={0} max={100} value={line.refundPct} onChange={(e) => onChange({ refundPct: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)) })} className="form-control" />
      </div>
      {canRemove && (
        <div style={{ alignSelf: "flex-end" }}>
          <button type="button" className="btn" onClick={onRemove}>Rimuovi</button>
        </div>
      )}
    </div>
  );
}
