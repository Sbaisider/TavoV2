"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";

type ApiError = { code?: string; message?: string; requestId?: string };
type Vista = "period" | "document" | "load";
type PeriodPreset = "this_month" | "last_month" | "year" | "custom" | "season";

type Summary = {
  spendTotalCents: number;
  refundTotalCents: number;
  netTotalCents: number;
  docCount: number;
  lineCount: number;
};

function getPeriodRange(preset: PeriodPreset, seasonDates?: { start: string; end: string }): { from: string; to: string } {
  const now = new Date();
  if (preset === "this_month") {
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: from.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
  }
  if (preset === "last_month") {
    const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const to = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }
  if (preset === "year") {
    const from = new Date(now.getFullYear(), 0, 1);
    return { from: from.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
  }
  if (preset === "season" && seasonDates) {
    return { from: seasonDates.start, to: seasonDates.end };
  }
  const from = new Date(now.getFullYear(), 0, 1);
  return { from: from.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
}

export default function AnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [topProducts, setTopProducts] = useState<{ productName: string; qty: number; costCents: number }[]>([]);

  const [vista, setVista] = useState<Vista>("period");
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>("year");
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
  const yearEnd = now.toISOString().slice(0, 10);
  const [fromDate, setFromDate] = useState(yearStart);
  const [toDate, setToDate] = useState(yearEnd);
  const [seasonId, setSeasonId] = useState("");
  const [docId, setDocId] = useState("");
  const [moveId, setMoveId] = useState("");

  const [seasons, setSeasons] = useState<{ id: string; name: string; startDate: string; endDate: string }[]>([]);
  const [purchases, setPurchases] = useState<{ id: string; docNumber: string; docDate: string; docType: string }[]>([]);
  const [loadMoves, setLoadMoves] = useState<{ id: string; productName: string; qty: number; createdAt: string }[]>([]);

  const loadOptions = useCallback(async () => {
    const [seaRes, purRes, movRes] = await Promise.all([
      fetch("/api/console/magazzino/seasons"),
      fetch("/api/console/purchases?limit=200"),
      fetch("/api/console/magazzino/moves/list?type=LOAD&limit=100"),
    ]);
    const seaJson = await seaRes.json().catch(() => ({}));
    const purJson = await purRes.json().catch(() => ({}));
    const movJson = await movRes.json().catch(() => ({}));
    if (seaRes.ok && seaJson?.ok) setSeasons(seaJson.data?.seasons ?? []);
    if (purRes.ok && purJson?.ok) setPurchases(purJson.data?.purchases ?? []);
    if (movRes.ok && movJson?.ok) setLoadMoves((movJson.data?.moves ?? []).map((m: { id: string; product: { name: string }; qty: number; createdAt: string | null }) => ({ id: m.id, productName: m.product?.name ?? "", qty: m.qty, createdAt: m.createdAt ?? "" })));
  }, []);

  const fetchData = useCallback(async () => {
    setError(null);
    let summaryUrl = "";
    if (vista === "period") {
      const season = seasonId ? seasons.find((s) => s.id === seasonId) : null;
      const range = getPeriodRange(periodPreset, season ? { start: season.startDate, end: season.endDate } : undefined);
      const from = periodPreset === "custom" ? fromDate : range.from;
      const to = periodPreset === "custom" ? toDate : range.to;
      summaryUrl = `/api/console/magazzino/analytics/summary?mode=period&from=${from}&to=${to}${seasonId && periodPreset === "season" ? `&seasonId=${seasonId}` : ""}`;
    } else if (vista === "document") {
      if (!docId) return;
      summaryUrl = `/api/console/magazzino/analytics/summary?mode=document&docId=${docId}`;
    } else {
      if (!moveId) return;
      summaryUrl = `/api/console/magazzino/analytics/summary?mode=load&moveId=${moveId}`;
    }

    const [sumRes, topRes] = await Promise.all([
      fetch(summaryUrl),
      vista === "period"
        ? (() => {
            const season = seasonId && periodPreset === "season" ? seasons.find((s) => s.id === seasonId) : null;
            const range = getPeriodRange(periodPreset, season ? { start: season.startDate, end: season.endDate } : undefined);
            const from = periodPreset === "custom" ? fromDate : range.from;
            const to = periodPreset === "custom" ? toDate : range.to;
            return fetch(`/api/console/magazzino/analytics/top-products?from=${from}&to=${to}&metric=cost&limit=10`);
          })()
        : Promise.resolve({ ok: false, json: async () => ({ ok: false, data: { products: [] } }) }),
    ]);
    const sumJson = await sumRes.json().catch(() => ({}));
    const topJson = await topRes.json().catch(() => ({}));
    if (sumRes.ok && sumJson?.ok) setSummary(sumJson.data);
    if (vista === "period" && topRes.ok && topJson?.ok) setTopProducts(topJson.data?.products ?? []);
    if (vista !== "period") setTopProducts([]);
    if (!sumRes.ok) setError({ code: sumJson?.error?.code, message: sumJson?.error?.message, requestId: sumJson?.requestId });
  }, [vista, periodPreset, fromDate, toDate, seasonId, docId, moveId, seasons]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await loadOptions();
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [loadOptions]);

  useEffect(() => {
    if (vista === "document" && !docId) return;
    if (vista === "load" && !moveId) return;
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, periodPreset, fromDate, toDate, seasonId, docId, moveId]);

  if (loading) {
    return (
      <div className="stack-lg">
        <h1 className="h1">Analytics</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <h1 className="h1" style={{ margin: 0 }}>Analytics</h1>
        <nav style={{ display: "flex", gap: 8, fontSize: 14 }}>
          <Link href="/console/app/magazzino" className="btn">Operazioni</Link>
          <Link href="/console/app/magazzino/catalogo" className="btn">Catalogo</Link>
          <Link href="/console/app/magazzino/fornitori" className="btn">Fornitori & Bolle</Link>
          <Link href="/console/app/magazzino/analytics" className="btn btn-primary">Analytics</Link>
        </nav>
      </header>

      <div className="card panel">
        <div className="card-body">
          <h2 className="h5" style={{ marginTop: 0 }}>Vista</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            <select
              value={vista}
              onChange={(e) => setVista(e.target.value as Vista)}
              className="form-control"
              style={{ width: "auto" }}
            >
              <option value="period">Periodo</option>
              <option value="document">Documento</option>
              <option value="load">Carico</option>
            </select>

            {vista === "period" && (
              <>
                <select
                  value={periodPreset}
                  onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
                  className="form-control"
                  style={{ width: "auto" }}
                >
                  <option value="this_month">Questo mese</option>
                  <option value="last_month">Mese scorso</option>
                  <option value="year">Anno</option>
                  <option value="custom">Custom</option>
                  <option value="season">Stagione</option>
                </select>
                {periodPreset === "custom" && (
                  <>
                    <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="form-control" style={{ width: "auto" }} />
                    <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="form-control" style={{ width: "auto" }} />
                  </>
                )}
                {periodPreset === "season" && (
                  <select value={seasonId} onChange={(e) => setSeasonId(e.target.value)} className="form-control" style={{ width: "auto", minWidth: 160 }}>
                    <option value="">Seleziona stagione</option>
                    {seasons.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
              </>
            )}
            {vista === "document" && (
              <select value={docId} onChange={(e) => setDocId(e.target.value)} className="form-control" style={{ width: "auto", minWidth: 200 }}>
                <option value="">Seleziona documento</option>
                {purchases.map((p) => (
                  <option key={p.id} value={p.id}>{p.docType} {p.docNumber} ({p.docDate})</option>
                ))}
              </select>
            )}
            {vista === "load" && (
              <select value={moveId} onChange={(e) => setMoveId(e.target.value)} className="form-control" style={{ width: "auto", minWidth: 200 }}>
                <option value="">Seleziona carico</option>
                {loadMoves.map((m) => (
                  <option key={m.id} value={m.id}>{m.productName} × {m.qty} — {m.createdAt ? new Date(m.createdAt).toLocaleDateString() : ""}</option>
                ))}
              </select>
            )}
            <button type="button" className="btn" onClick={() => fetchData()}>Aggiorna</button>
          </div>
        </div>
      </div>

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: 8 }}>
          <span style={{ flex: 1 }}>{error.message}</span>
          <button type="button" className="btn" onClick={() => fetchData()}>Riprova</button>
        </div>
      )}

      {summary && (
        <div className="card panel">
          <div className="card-body">
            <h2 className="h5" style={{ marginTop: 0 }}>Riepilogo</h2>
            <p style={{ margin: 0 }}>Spesa: €{(summary.spendTotalCents / 100).toFixed(2)}</p>
            <p style={{ margin: 0 }}>Rimborso: €{(summary.refundTotalCents / 100).toFixed(2)}</p>
            <p style={{ margin: 0, fontWeight: 600 }}>Netto: €{(summary.netTotalCents / 100).toFixed(2)}</p>
            <p style={{ margin: 0, opacity: 0.8 }}>Documenti: {summary.docCount} · Righe: {summary.lineCount}</p>
          </div>
        </div>
      )}

      {vista === "period" && topProducts.length > 0 && (
        <div className="card panel">
          <div className="card-body">
            <h2 className="h5" style={{ marginTop: 0 }}>Top prodotti (per costo)</h2>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {topProducts.map((p, i) => (
                <li key={i} style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                  {p.productName} — qty {p.qty} — €{(p.costCents / 100).toFixed(2)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {summary?.docCount === 0 && summary?.lineCount === 0 && !error && vista === "period" && (
        <div className="card panel">
          <div className="card-body">
            <p style={{ margin: 0 }}>Nessun dato nel periodo. Crea documenti d’acquisto per vedere spesa e rimborsi.</p>
          </div>
        </div>
      )}
    </div>
  );
}
