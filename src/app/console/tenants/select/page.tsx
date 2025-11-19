"use client";
import { useEffect, useState } from "react";

type Tenant = { id: string; name: string };

export default function SelectTenantPage() {
  const [items, setItems] = useState<Tenant[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/tenants/my", { cache: "no-store" });
        const j = await r.json();
        if (!r.ok || !j?.ok) {
          setErr("Non sei collegato a nessuna discoteca.");
          setItems([]);
        } else {
          setItems(j.tenants || []);
          if ((j.tenants || []).length === 1) {
            // auto-seleziona se è una sola
            await select((j.tenants[0] as Tenant).id);
          }
        }
      } catch {
        setErr("Errore di rete.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function select(tenantId: string) {
    try {
      const r = await fetch("/api/session/select-tenant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId })
      });
      const j = await r.json();
      if (!r.ok || !j?.ok) {
        setErr("Selezione non valida.");
        return;
      }
      window.location.href = "/console/dashboard";
    } catch {
      setErr("Errore di rete.");
    }
  }

  return (
    <main className="container" style={{ padding: 24 }}>
      <h1 className="h1">Seleziona discoteca</h1>
      {loading && <p>Carico…</p>}
      {err && <p className="text-red-400">{err}</p>}
      <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0, gap: 12 }}>
        {items.map(t => (
          <li key={t.id} className="glass" style={{ padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t.name}</span>
            <button className="btn btn-primary" onClick={() => select(t.id)}>Entra</button>
          </li>
        ))}
      </ul>
      {!loading && items.length === 0 && !err && (
        <p className="small" style={{ opacity: .8 }}>Nessuna discoteca associata al tuo account. Chiedi a un admin.</p>
      )}
    </main>
  );
}
