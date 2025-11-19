"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { DASHBOARD } from "@/lib/paths";
import styles from "../layout.module.css";

type Ten = { id: string; name: string; slug: string };

export default function AdminTenants() {
  const [items, setItems] = useState<Ten[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [enteringId, setEnteringId] = useState<string | null>(null);

  // "+" popover
  const [openCreate, setOpenCreate] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  async function load() {
    try {
      const r = await api<{ tenants: Ten[] }>("/api/admin/tenants");
      setItems(r.tenants);
    } catch (e: any) {
      setErr(e?.message || "Errore");
    }
  }
  useEffect(() => { load(); }, []);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!popRef.current) return;
      if (!popRef.current.contains(e.target as Node)) setOpenCreate(false);
    }
    function onEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenCreate(false);
    }
    if (openCreate) {
      document.addEventListener("mousedown", onDoc);
      document.addEventListener("keydown", onEsc);
      return () => {
        document.removeEventListener("mousedown", onDoc);
        document.removeEventListener("keydown", onEsc);
      };
    }
  }, [openCreate]);

  async function createTenant(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await api("/api/admin/tenants", { method: "POST", body: JSON.stringify({ name, slug }) });
      setName(""); setSlug("");
      setOpenCreate(false);
      await load();
    } catch (e: any) {
      setErr(e?.message || "Errore");
    }
  }

  async function enter(tid: string) {
    try {
      setEnteringId(tid);
      await api("/api/admin/impersona", { method: "POST", body: JSON.stringify({ tenantId: tid }) });
      location.href = DASHBOARD;
    } finally {
      setEnteringId(null);
    }
  }

  async function removeTenant(tid: string) {
    setErr(null);
    setDeletingId(tid);
    try {
      await api(`/api/admin/tenants/${tid}`, { method: "DELETE" });
      setConfirmId(null);
      await load();
    } catch (e: any) {
      setErr(e?.message || "Errore");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      {/* Header + "+" */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, position: "relative" }}>
        <h1 className="h1" style={{ margin: 0, lineHeight: "1" }}>Admin</h1>

        <div style={{ position: "relative" }}>
          <button
            type="button"
            aria-label="Crea discoteca"
            className="btn-ocra-circle"
            onClick={() => setOpenCreate(v => !v)}
          >
            +
          </button>

          {openCreate && (
            <div
              ref={popRef}
              role="dialog"
              aria-label="Nuova discoteca"
              className="glass"
              style={{
                position: "absolute",
                top: "50%",
                left: "calc(100% + 12px)",
                transform: "translateY(-50%)",
                padding: 12,
                minWidth: 360,
                zIndex: 20,
                display: "flex",
                flexDirection: "column",
                gap: 8
              }}
            >
              <form onSubmit={createTenant} className={styles.row} style={{ width: "100%" }}>
                <input
                  className="input"
                  placeholder="Nome"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Slug (bohemia, musa…)"
                  value={slug}
                  onChange={e => setSlug(e.target.value)}
                  required
                />
                <button className="btn btn-primary" type="submit">Crea</button>
                <button type="button" className="btn" onClick={() => setOpenCreate(false)}>Annulla</button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Error */}
      {err && (
        <div className="card panel" style={{ border: "1px solid rgba(255,107,107,0.25)" }}>
          <p className="small" style={{ margin: 0, color: "#ff6b6b" }}>{err}</p>
        </div>
      )}

      {/* Lista */}
      <div className="stack" style={{ width: "100%" }}>
        {items.length === 0 ? (
          <div className="card panel">
            <p className="small" style={{ margin: 0 }}>Nessuna discoteca creata.</p>
          </div>
        ) : (
          <div className="stack">
            {items.map(t => {
              const isDeleting = deletingId === t.id;
              const isEntering = enteringId === t.id;
              return (
                <div key={t.id} className="glass">
                  <div className={styles.rowBetween}>
                    <div className="stack-sm">
                      <div style={{ fontWeight: 700 }}>{t.name}</div>
                      <div className="small" style={{ opacity: 0.85 }}>/{t.slug}</div>
                    </div>
                    <div className={styles.row}>
                      <button className="btn btn-primary" onClick={() => enter(t.id)} disabled={isDeleting || isEntering}>
                        {isEntering ? "Entrando…" : "Entra"}
                      </button>
                      <button
                        className="btn"
                        title="Elimina discoteca"
                        onClick={() => setConfirmId(t.id)}
                        disabled={isEntering}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Conferma eliminazione */}
      {confirmId && (
        <>
          <div className="modal-backdrop" aria-hidden="true" />
          <div className="glass modal-card" role="dialog" aria-modal="false" aria-label="Conferma eliminazione">
            <div className="stack-sm">
              <h2 className="h3" style={{ margin: 0 }}>Eliminare la discoteca?</h2>
              <p className="small" style={{ opacity: 0.9, margin: 0 }}>
                L’operazione è irreversibile. Sei sicuro di voler procedere?
              </p>
            </div>

            <div className={styles.row} style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button className="btn" onClick={() => setConfirmId(null)} disabled={deletingId === confirmId}>
                Annulla
              </button>
              <button
                className="btn btn-danger"
                onClick={() => removeTenant(confirmId)}
                disabled={deletingId === confirmId}
              >
                {deletingId === confirmId ? "Eliminando…" : "Elimina"}
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
