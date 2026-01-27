// src/app/console/select-tenant/page.tsx
/*
Pagina selezione tenant migliorata:
- Auto-selezione se c'è solo 1 tenant
- UI compatta per più tenant
- Error handling migliorato con bottone "Riprova"
- IMPORTANTE: invia sempre { tenantId: UUID } al backend, mai slug o tenantKey
*/
"use client";

import { useEffect, useState } from "react";

// Tenant con id UUID (da /api/tenants/my)
type Tenant = { id: string; name: string };

export default function SelectTenantPage() {
  const [items, setItems] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [autoSelecting, setAutoSelecting] = useState(false);

  useEffect(() => {
    loadTenants();
  }, []);

  async function loadTenants() {
    try {
      setLoading(true);
      setErr(null);

      const r = await fetch("/api/tenants/my", { cache: "no-store" });
      const j = await r.json();

      if (!r.ok || !j?.ok) {
        setErr("Non sei collegato a nessuna discoteca.");
        setItems([]);
        setLoading(false);
        return;
      }

      const list: Tenant[] = Array.isArray(j.tenants) ? j.tenants : [];
      setItems(list);

      // Auto-selezione se c'è solo 1 tenant
      // Usa sempre tenant.id (UUID), mai slug o tenantKey
      if (list.length === 1) {
        setAutoSelecting(true);
        await handleSelect(list[0].id, true); // list[0].id è sempre UUID
      } else {
        setLoading(false);
      }
    } catch (e) {
      setErr("Errore nel recupero dei locali collegati al tuo account.");
      setLoading(false);
    }
  }

  async function handleSelect(tenantId: string, isAutoSelect = false) {
    // IMPORTANTE: tenantId è sempre un UUID (da tenant.id), mai slug o tenantKey
    try {
      if (!isAutoSelect) {
        setSelectingId(tenantId);
      }
      setErr(null);

      // POST con { tenantId: UUID } - il backend si aspetta sempre UUID
      const r = await fetch("/api/tenants/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId }), // Sempre UUID, mai slug o tenantKey
      });

      const j = await r.json();

      if (!r.ok || !j?.ok) {
        // Mostra errore specifico
        const errorMessage = j?.error?.message || j?.error || "Errore sconosciuto";
        const statusCode = r.status;
        
        let errorText: string;
        if (statusCode === 404) {
          errorText = "Route non trovata. Verifica che l'endpoint /api/tenants/select esista.";
        } else if (statusCode === 401) {
          errorText = "Sessione scaduta. Effettua nuovamente il login.";
        } else if (statusCode === 403) {
          errorText = "Non sei autorizzato a selezionare questo locale.";
        } else if (statusCode === 400) {
          errorText = `Errore di validazione: ${errorMessage}`;
        } else {
          errorText = `Errore ${statusCode}: ${errorMessage}`;
        }

        setErr(errorText);
        setSelectingId(null);
        setAutoSelecting(false);
        setLoading(false);
        return;
      }

      // Successo: redirect a /console/app (non /console per evitare loop)
      window.location.href = "/console/app";
    } catch (e) {
      // Errore di rete (fetch fallito)
      const errorMessage = e instanceof Error ? e.message : "Errore di rete";
      setErr(`Errore di rete: ${errorMessage}`);
      setSelectingId(null);
      setAutoSelecting(false);
      setLoading(false);
    }
  }

  // Auto-selezione in corso: mostra solo spinner
  if (autoSelecting) {
    return (
      <div className="stack-lg" style={{ textAlign: "center", padding: "48px 24px" }}>
        <div className="stack-sm">
          <p className="helper" style={{ fontSize: "16px", margin: 0 }}>
            Sto aprendo la console…
          </p>
          <div style={{ marginTop: 16 }}>
            <div
              style={{
                display: "inline-block",
                width: 24,
                height: 24,
                border: "3px solid var(--line)",
                borderTopColor: "var(--accent)",
                borderRadius: "50%",
                animation: "spin 0.8s linear infinite",
              }}
            />
          </div>
        </div>
        <style jsx>{`
          @keyframes spin {
            to {
              transform: rotate(360deg);
            }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div className="stack-md" style={{ maxWidth: 800, margin: "0 auto" }}>
      {/* Header compatto */}
      <header className="stack-xs" style={{ marginBottom: 24 }}>
        <h2 className="h2" style={{ margin: 0, fontSize: "24px" }}>
          Scegli il tuo locale
        </h2>
        {items.length > 1 && (
          <p className="helper" style={{ margin: 0, fontSize: "14px" }}>
            Seleziona dove vuoi lavorare adesso
          </p>
        )}
      </header>

      {/* Error con bottone Riprova */}
      {err && (
        <div className="card" style={{ backgroundColor: "var(--bg-elev)", border: "1px solid var(--line)" }}>
          <div className="card-body stack-sm">
            <div className="alert alert-danger" style={{ margin: 0, padding: "12px 16px" }}>
              {err}
            </div>
            <button
              className="btn"
              onClick={() => {
                setErr(null);
                loadTenants();
              }}
              style={{ alignSelf: "flex-start" }}
            >
              Riprova
            </button>
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && !autoSelecting && (
        <div className="card">
          <div className="card-body">
            <p className="helper" style={{ margin: 0 }}>
              Carico i locali collegati al tuo account…
            </p>
          </div>
        </div>
      )}

      {/* Nessun tenant */}
      {!loading && items.length === 0 && !err && (
        <div className="card">
          <div className="card-body stack-sm">
            <p className="helper" style={{ margin: 0 }}>
              Il tuo utente non risulta collegato a nessuna discoteca.
            </p>
            <p className="helper" style={{ margin: 0, fontSize: "14px" }}>
              Contatta l&apos;assistenza Tavò per collegare il tuo account a un locale.
            </p>
          </div>
        </div>
      )}

      {/* Lista tenant (se > 1) */}
      {!loading && items.length > 1 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 16,
          }}
        >
          {items.map((tenant) => (
            <button
              key={tenant.id}
              className="card panel glass"
              onClick={() => handleSelect(tenant.id)} // tenant.id è sempre UUID, mai slug o tenantKey
              disabled={!!selectingId}
              style={{
                textAlign: "left",
                cursor: selectingId ? "not-allowed" : "pointer",
                opacity: selectingId && selectingId !== tenant.id ? 0.6 : 1,
                border: "1px solid var(--line)",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                if (!selectingId) {
                  e.currentTarget.style.borderColor = "var(--accent)";
                  e.currentTarget.style.transform = "translateY(-2px)";
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "var(--line)";
                e.currentTarget.style.transform = "translateY(0)";
              }}
            >
              <div className="card-body stack-sm">
                <p className="label" style={{ margin: 0, fontSize: "12px", opacity: 0.8 }}>
                  Locale
                </p>
                <h3 className="h3" style={{ margin: 0, fontSize: "18px" }}>
                  {tenant.name}
                </h3>
                <p className="helper" style={{ margin: 0, fontSize: "13px" }}>
                  {selectingId === tenant.id
                    ? "Sto entrando…"
                    : "Clicca per entrare"}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
