"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";

type ApiError = { code?: string; message?: string; requestId?: string };
type Supplier = { id: string; name: string; vat: string | null; email: string | null; phone: string | null; isActive: boolean };
type Purchase = { id: string; docType: string; docNumber: string; docDate: string };

const emptyForm = { name: "", vat: "", email: "", phone: "", isActive: true };

function PurchaseRow({ doc, onRefresh }: { doc: Purchase; onRefresh: () => void }) {
  const [applyBusy, setApplyBusy] = useState(false);
  const applyToStock = async () => {
    setApplyBusy(true);
    try {
      const res = await fetch(`/api/console/purchases/${doc.id}/apply-to-stock`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) onRefresh();
    } finally {
      setApplyBusy(false);
    }
  };
  return (
    <li style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <span>{doc.docType} {doc.docNumber} — {doc.docDate}</span>
      <button type="button" className="btn" onClick={applyToStock} disabled={applyBusy}>{applyBusy ? "..." : "Applica a stock"}</button>
    </li>
  );
}

export default function FornitoriPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setError(null);
    const [supRes, purRes] = await Promise.all([
      fetch("/api/console/suppliers"),
      fetch("/api/console/purchases"),
    ]);
    const supJson = await supRes.json().catch(() => ({}));
    const purJson = await purRes.json().catch(() => ({}));
    if (supRes.ok && supJson?.ok) setSuppliers(supJson.data?.suppliers ?? []);
    if (purRes.ok && purJson?.ok) setPurchases(purJson.data?.purchases ?? []);
    if (!supRes.ok) setError({ code: supJson?.error?.code, message: supJson?.error?.message, requestId: supJson?.requestId });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await fetchData();
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [fetchData]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormError(null);
    setShowCreate(true);
  };
  const openEdit = (s: Supplier) => {
    setShowCreate(false);
    setForm({
      name: s.name,
      vat: s.vat ?? "",
      email: s.email ?? "",
      phone: s.phone ?? "",
      isActive: s.isActive,
    });
    setFormError(null);
    setEditingId(s.id);
  };
  const cancelForm = () => {
    setShowCreate(false);
    setEditingId(null);
    setForm(emptyForm);
    setFormError(null);
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim()) {
      setFormError("Nome richiesto");
      return;
    }
    setSubmitBusy(true);
    try {
      const res = await fetch("/api/console/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          vat: form.vat.trim() || null,
          email: form.email.trim() || null,
          phone: form.phone.trim() || null,
          isActive: form.isActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        cancelForm();
        await fetchData();
      } else {
        setFormError(json?.error?.message ?? "Errore creazione");
      }
    } finally {
      setSubmitBusy(false);
    }
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setFormError(null);
    if (!form.name.trim()) {
      setFormError("Nome richiesto");
      return;
    }
    setSubmitBusy(true);
    try {
      const res = await fetch(`/api/console/suppliers/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          vat: form.vat.trim() || null,
          email: form.email.trim() || null,
          phone: form.phone.trim() || null,
          isActive: form.isActive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok) {
        cancelForm();
        await fetchData();
      } else {
        setFormError(json?.error?.message ?? "Errore aggiornamento");
      }
    } finally {
      setSubmitBusy(false);
    }
  };

  const isFormOpen = showCreate || editingId !== null;
  const isEdit = editingId !== null;

  if (loading) {
    return (
      <div className="stack-lg">
        <h1 className="h1">Fornitori & Bolle</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>Caricamento...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <h1 className="h1" style={{ margin: 0 }}>Fornitori & Bolle</h1>
        <nav style={{ display: "flex", gap: 8, fontSize: 14 }}>
          <Link href="/console/app/magazzino" className="btn">Operazioni</Link>
          <Link href="/console/app/magazzino/catalogo" className="btn">Catalogo</Link>
          <Link href="/console/app/magazzino/fornitori" className="btn btn-primary">Fornitori & Bolle</Link>
          <Link href="/console/app/magazzino/analytics" className="btn">Analytics</Link>
        </nav>
      </header>

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 12px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: 8 }}>
          <span style={{ flex: 1 }}>{error.message}</span>
          <button type="button" className="btn" onClick={() => fetchData()}>Riprova</button>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
        <div className="card panel">
          <div className="card-body">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <h2 className="h5" style={{ margin: 0 }}>Fornitori</h2>
              <button type="button" className="btn btn-primary" onClick={openCreate}>Nuovo fornitore</button>
            </div>

            {isFormOpen && (
              <form
                onSubmit={isEdit ? submitEdit : submitCreate}
                className="stack-md"
                style={{ padding: "12px 0", borderBottom: "1px solid var(--line)", marginBottom: 12 }}
              >
                {formError && (
                  <div style={{ padding: "6px 10px", background: "var(--danger-bg)", color: "var(--danger)", borderRadius: 6, fontSize: 14 }}>{formError}</div>
                )}
                <div>
                  <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Nome *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="form-control"
                    placeholder="Ragione sociale"
                    autoFocus
                  />
                </div>
                <div>
                  <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>P.IVA</label>
                  <input
                    type="text"
                    value={form.vat}
                    onChange={(e) => setForm((f) => ({ ...f, vat: e.target.value }))}
                    className="form-control"
                    placeholder="IT12345678901"
                  />
                </div>
                <div>
                  <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    className="form-control"
                    placeholder="fornitore@example.com"
                  />
                </div>
                <div>
                  <label style={{ display: "block", marginBottom: 4, fontSize: 14 }}>Telefono</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="form-control"
                    placeholder="+39 ..."
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    id="supplier-active"
                    checked={form.isActive}
                    onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                  />
                  <label htmlFor="supplier-active" style={{ fontSize: 14 }}>Attivo</label>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="submit" className="btn btn-primary" disabled={submitBusy}>
                    {submitBusy ? "Salvataggio..." : isEdit ? "Salva" : "Crea"}
                  </button>
                  <button type="button" className="btn" onClick={cancelForm}>Annulla</button>
                </div>
              </form>
            )}

            {suppliers.length === 0 && !isFormOpen ? (
              <p style={{ margin: 0, opacity: 0.8 }}>Nessun fornitore. Clicca &quot;Nuovo fornitore&quot; per aggiungerne uno.</p>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {suppliers.map((s) => (
                  <li key={s.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div>
                      <span style={{ fontWeight: s.isActive ? 500 : 400, opacity: s.isActive ? 1 : 0.7 }}>{s.name}</span>
                      {s.vat && <span style={{ marginLeft: 8, fontSize: 13, opacity: 0.8 }}>P.IVA {s.vat}</span>}
                    </div>
                    <button type="button" className="btn" onClick={() => openEdit(s)}>Modifica</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="card panel">
          <div className="card-body">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <h2 className="h5" style={{ margin: 0 }}>Ultimi documenti</h2>
              <Link href="/console/app/magazzino/fornitori/nuovo-documento" className="btn btn-primary">Nuovo documento</Link>
            </div>
            {purchases.length === 0 ? (
              <p style={{ margin: 0, opacity: 0.8 }}>Nessun documento d’acquisto.</p>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {purchases.slice(0, 15).map((p) => (
                  <PurchaseRow key={p.id} doc={p} onRefresh={fetchData} />
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
