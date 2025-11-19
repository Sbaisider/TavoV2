"use client";

import { useEffect, useMemo, useState } from "react";

type Tenant = {
  id: string;
  name: string;
  slug: string | null;
  vat_number: string | null;
  address: string | null;
  city: string | null;
  zip: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  owner_user_id: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  approved_at: string | null;
};

export default function AdminTenants() {
  const [tab, setTab] = useState<"pending" | "approved" | "rejected">("pending");
  const [rows, setRows] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function load(status: "pending" | "approved" | "rejected") {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(`/api/admin/tenants?status=${status}`, {
        cache: "no-store",
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.ok !== true) throw new Error(j?.error || "SERVER_ERROR");
      const data = Array.isArray(j?.data) ? j.data : [];
      setRows(data);
    } catch (e: any) {
      setRows([]);
      setErr(e?.message || "Errore di caricamento");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(tab);
  }, [tab]);

  async function approve(id: string) {
    const r = await fetch("/api/admin/tenants/approve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: id }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.ok !== true) {
      alert("Errore approvazione");
      return;
    }
    load(tab);
  }

  async function reject(id: string) {
    const r = await fetch("/api/admin/tenants/reject", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: id, reason }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.ok !== true) {
      alert("Errore rifiuto");
      return;
    }
    setReason("");
    load(tab);
  }

  const title = useMemo(() => {
    if (tab === "pending") return "Richieste in attesa";
    if (tab === "approved") return "Discoteche approvate";
    return "Discoteche rifiutate";
  }, [tab]);

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <header className="stack-sm" style={{ marginBottom: 16 }}>
        <h1 className="h1" style={{ margin: 0 }}>
          Area Admin Tavò
        </h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            className={`btn ${tab === "pending" ? "btn-primary" : ""}`}
            onClick={() => setTab("pending")}
          >
            In attesa
          </button>
          <button
            className={`btn ${tab === "approved" ? "btn-primary" : ""}`}
            onClick={() => setTab("approved")}
          >
            Approvate
          </button>
          <button
            className={`btn ${tab === "rejected" ? "btn-primary" : ""}`}
            onClick={() => setTab("rejected")}
          >
            Rifiutate
          </button>
        </div>
      </header>

      <h2 className="h2" style={{ marginTop: 8, marginBottom: 12 }}>
        {title}
      </h2>

      {/* Stato */}
      {loading && (
        <div className="glass" style={{ padding: 16 }}>
          Caricamento…
        </div>
      )}
      {err && (
        <div
          className="glass"
          style={{ padding: 16, color: "var(--danger)" }}
        >
          {err}
        </div>
      )}

      {/* Lista */}
      <div className="stack" style={{ width: "100%" }}>
        {!loading && !err && rows.length === 0 && (
          <div className="glass" style={{ padding: 16 }}>
            <p className="small" style={{ margin: 0 }}>
              Nessuna discoteca trovata.
            </p>
          </div>
        )}

        {rows.map((t) => (
          <div
            key={t.id}
            className="glass"
            style={{ padding: 16, display: "grid", gap: 8 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div className="stack-sm">
                <div style={{ fontWeight: 700 }}>{t.name}</div>
                <div className="small" style={{ opacity: 0.85 }}>
                  <b>VAT:</b> {t.vat_number || "—"} • <b>Città:</b>{" "}
                  {t.city || "—"} • <b>Stato:</b> {t.status}
                </div>
                <div className="small" style={{ opacity: 0.85 }}>
                  <b>Contatto:</b> {t.contact_name || "—"} —{" "}
                  {t.contact_email || "—"}{" "}
                  {t.contact_phone ? `(${t.contact_phone})` : ""}
                </div>
                {t.address && (
                  <div className="small" style={{ opacity: 0.85 }}>
                    {t.address} {t.zip || ""}
                  </div>
                )}
                <div className="small" style={{ opacity: 0.7 }}>
                  Creato:{" "}
                  {new Date(t.created_at).toLocaleString("it-IT")}
                  {t.approved_at
                    ? ` • Approvato: ${new Date(
                        t.approved_at
                      ).toLocaleString("it-IT")}`
                    : ""}
                </div>
              </div>

              {tab === "pending" ? (
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <input
                    placeholder="Motivo rifiuto (opzionale)"
                    className="input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    style={{ minWidth: 260 }}
                  />
                  <button className="btn" onClick={() => reject(t.id)}>
                    Rifiuta
                  </button>
                  <button
                    className="btn btn-primary"
                    onClick={() => approve(t.id)}
                  >
                    Approva
                  </button>
                </div>
              ) : (
                <div className="small" style={{ opacity: 0.9 }}>
                  {tab === "approved" && t.approved_at
                    ? `Approvata il ${new Date(
                        t.approved_at
                      ).toLocaleString("it-IT")}`
                    : ""}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
