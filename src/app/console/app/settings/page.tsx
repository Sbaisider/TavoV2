// src/app/console/app/settings/page.tsx
/*
Pagina "Impostazioni locale" - Configurazione default PR e altre impostazioni del tenant
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { TenantPrDefaults, PRPolicy } from "@/lib/eventOptions";

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [prDefaults, setPrDefaults] = useState<TenantPrDefaults | null>(null);

  useEffect(() => {
    loadPrDefaults();
  }, []);

  async function loadPrDefaults() {
    try {
      setLoading(true);
      setError(null);

      const res = await fetch("/api/console/tenant/pr-defaults", { cache: "no-store" });
      const json = await res.json();

      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore nel caricamento dei default PR");
        return;
      }

      setPrDefaults(json.data?.prDefaults || null);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  async function savePrDefaults() {
    if (!prDefaults) return;

    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/console/tenant/pr-defaults", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: prDefaults.enabled,
          policy: prDefaults.policy,
        }),
      });

      const json = await res.json();

      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante il salvataggio");
        return;
      }

      setSuccess("Default PR salvati con successo");
      setTimeout(() => setSuccess(null), 3000);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  function formatDate(dateStr: string | null): string {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      return d.toISOString().slice(0, 16);
    } catch {
      return dateStr;
    }
  }

  if (loading) {
    return (
      <div className="stack-lg">
        <p className="helper">Caricamento impostazioni...</p>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      {/* Header */}
      <header className="stack-sm">
        <Link href="/console/app" className="btn" style={{ textDecoration: "none", width: "fit-content" }}>
          ← Dashboard
        </Link>
        <h1 className="h1" style={{ margin: 0 }}>Impostazioni locale</h1>
        <p className="lead" style={{ maxWidth: 720 }}>
          Configura le impostazioni predefinite per il tuo locale. Queste verranno applicate ai nuovi eventi.
        </p>
      </header>

      {/* Error */}
      {error && (
        <div className="card" style={{ backgroundColor: "var(--bg-elev)", border: "1px solid var(--line)" }}>
          <div className="card-body">
            <div className="alert alert-danger" style={{ margin: 0 }}>
              {error}
            </div>
          </div>
        </div>
      )}

      {/* Success */}
      {success && (
        <div className="card" style={{ backgroundColor: "var(--accent)", color: "var(--bg)", border: "none" }}>
          <div className="card-body">
            <p style={{ margin: 0, fontWeight: 600 }}>✓ {success}</p>
          </div>
        </div>
      )}

      {/* Default PR Settings */}
      {prDefaults && (
        <section className="card panel">
          <div className="card-body stack-md">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <h2 className="h3" style={{ margin: 0 }}>Default Liste PR</h2>
              <button
                className="btn btn-primary"
                onClick={savePrDefaults}
                disabled={saving}
              >
                {saving ? "Salvataggio..." : "Salva modifiche"}
              </button>
            </div>

            <p className="helper">
              Queste impostazioni verranno applicate automaticamente ai nuovi eventi. Puoi sempre sovrascriverle per singolo evento.
            </p>

            {/* Toggle enabled */}
            <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
              <div className="card-body stack-sm">
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={prDefaults.enabled}
                    onChange={(e) => setPrDefaults({ ...prDefaults, enabled: e.target.checked })}
                  />
                  <span className="h4" style={{ margin: 0 }}>Liste PR abilitate di default</span>
                </label>
                {!prDefaults.enabled && (
                  <p className="helper" style={{ margin: "8px 0 0 28px", opacity: 0.8 }}>
                    Le liste PR saranno disabilitate di default per i nuovi eventi.
                  </p>
                )}
              </div>
            </div>

            {prDefaults.enabled && (
              <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
                <div className="card-body stack-sm">
                  <h3 className="h4">Policy PR di default</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div className="stack-xs">
                      <label className="label">Modalità</label>
                      <select
                        value={prDefaults.policy.mode}
                        onChange={(e) =>
                          setPrDefaults({
                            ...prDefaults,
                            policy: { ...prDefaults.policy, mode: e.target.value as "FREE" | "INVITO" },
                          })
                        }
                        className="input"
                      >
                        <option value="FREE">FREE (Lista aperta)</option>
                        <option value="INVITO">INVITO (Solo con invito)</option>
                      </select>
                    </div>
                    <div className="stack-xs">
                      <label className="label">Max per invito</label>
                      <input
                        type="number"
                        min="1"
                        value={prDefaults.policy.maxPerInvite || ""}
                        onChange={(e) =>
                          setPrDefaults({
                            ...prDefaults,
                            policy: { ...prDefaults.policy, maxPerInvite: e.target.value ? parseInt(e.target.value) : null },
                          })
                        }
                        className="input"
                        placeholder="Illimitato"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Max per lista</label>
                      <input
                        type="number"
                        min="1"
                        value={prDefaults.policy.maxPerList || ""}
                        onChange={(e) =>
                          setPrDefaults({
                            ...prDefaults,
                            policy: { ...prDefaults.policy, maxPerList: e.target.value ? parseInt(e.target.value) : null },
                          })
                        }
                        className="input"
                        placeholder="Illimitato"
                      />
                    </div>
                    <div className="stack-xs">
                      <label className="label">Chiusura iscrizioni (default)</label>
                      <input
                        type="datetime-local"
                        value={formatDate(prDefaults.policy.closeAt)}
                        onChange={(e) =>
                          setPrDefaults({
                            ...prDefaults,
                            policy: { ...prDefaults.policy, closeAt: e.target.value || null },
                          })
                        }
                        className="input"
                      />
                    </div>
                    <div className="stack-xs">
                      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={prDefaults.policy.requireApproval}
                          onChange={(e) =>
                            setPrDefaults({
                              ...prDefaults,
                              policy: { ...prDefaults.policy, requireApproval: e.target.checked },
                            })
                          }
                        />
                        <span>Richiedi approvazione (default)</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Gestione Membri e Ruoli */}
      <TenantMembershipsSection />

      {/* Placeholder per altre impostazioni */}
      <section className="card panel">
        <div className="card-body">
          <h2 className="h3" style={{ margin: 0 }}>Altre impostazioni</h2>
          <p className="helper" style={{ marginTop: 8 }}>
            Altre impostazioni del locale saranno disponibili in futuro (logo, orari, metodi di pagamento, ecc.).
          </p>
        </div>
      </section>
    </div>
  );
}

// Componente separato per la gestione membri
function TenantMembershipsSection() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<
    Array<{
      id: string;
      userId: string;
      email: string;
      username: string;
      roles: string[];
      createdAt: string | null;
    }>
  >([]);
  const [newUserIdentifier, setNewUserIdentifier] = useState("");
  const [newUserRoles, setNewUserRoles] = useState<string[]>([]);
  const [removingUserId, setRemovingUserId] = useState<string | null>(null);

  const availableRoles = ["admin", "manager", "pr", "staff", "staff_bar", "staff_cambusa"];

  useEffect(() => {
    loadMemberships();
  }, []);

  async function loadMemberships() {
    try {
      setLoading(true);
      setError(null);

      const res = await fetch("/api/console/tenant/memberships", { cache: "no-store" });
      const json = await res.json();

      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore nel caricamento dei membri");
        return;
      }

      setMemberships(json.data?.memberships || []);
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setLoading(false);
    }
  }

  async function addOrUpdateMembership() {
    if (!newUserIdentifier.trim() || newUserRoles.length === 0) {
      setError("Email/username e almeno un ruolo richiesti");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/console/tenant/memberships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userIdentifier: newUserIdentifier.trim(),
          roles: newUserRoles,
        }),
      });

      const json = await res.json();

      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante il salvataggio");
        return;
      }

      setSuccess(
        json.data?.action === "created" ? "Membro aggiunto con successo" : "Ruoli aggiornati con successo"
      );
      setTimeout(() => setSuccess(null), 3000);
      setNewUserIdentifier("");
      setNewUserRoles([]);
      await loadMemberships();
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  async function removeMembership(userId: string) {
    if (!confirm("Rimuovere questo membro dal tenant?")) {
      return;
    }

    setRemovingUserId(userId);
    setError(null);

    try {
      const res = await fetch(`/api/console/tenant/memberships/${userId}`, {
        method: "DELETE",
      });

      const json = await res.json();

      if (!res.ok || json.ok === false) {
        setError(json.error?.message || "Errore durante la rimozione");
        return;
      }

      setSuccess("Membro rimosso con successo");
      setTimeout(() => setSuccess(null), 3000);
      await loadMemberships();
    } catch (e: any) {
      setError(e.message || "Errore di rete");
    } finally {
      setRemovingUserId(null);
    }
  }

  function toggleRole(role: string) {
    if (newUserRoles.includes(role)) {
      setNewUserRoles(newUserRoles.filter((r) => r !== role));
    } else {
      setNewUserRoles([...newUserRoles, role]);
    }
  }

  return (
    <section className="card panel">
      <div className="card-body stack-md">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <h2 className="h3" style={{ margin: 0 }}>Membri e Ruoli</h2>
          <button
            className="btn"
            onClick={loadMemberships}
            disabled={loading}
          >
            {loading ? "Caricamento..." : "Aggiorna"}
          </button>
        </div>

        <p className="helper">
          Gestisci i membri del tenant e i loro ruoli. I ruoli determinano i permessi nella console.
        </p>

        {/* Error */}
        {error && (
          <div className="alert alert-danger" style={{ margin: 0 }}>
            {error}
          </div>
        )}

        {/* Success */}
        {success && (
          <div className="alert" style={{ margin: 0, backgroundColor: "var(--accent)", color: "var(--bg)" }}>
            ✓ {success}
          </div>
        )}

        {/* Form aggiungi/aggiorna membro */}
        <div className="card" style={{ backgroundColor: "var(--bg-elev)", marginTop: 16 }}>
          <div className="card-body stack-sm">
            <h3 className="h4">Aggiungi o aggiorna membro</h3>
            <div className="stack-sm">
              <label className="label">Email o Username</label>
              <input
                type="text"
                value={newUserIdentifier}
                onChange={(e) => setNewUserIdentifier(e.target.value)}
                className="input"
                placeholder="user@example.com o username"
                disabled={saving}
              />
            </div>
            <div className="stack-sm">
              <label className="label">Ruoli</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {availableRoles.map((role) => (
                  <label
                    key={role}
                    style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                  >
                    <input
                      type="checkbox"
                      checked={newUserRoles.includes(role)}
                      onChange={() => toggleRole(role)}
                      disabled={saving}
                    />
                    <span>{role}</span>
                  </label>
                ))}
              </div>
            </div>
            <button
              className="btn btn-primary"
              onClick={addOrUpdateMembership}
              disabled={saving || !newUserIdentifier.trim() || newUserRoles.length === 0}
            >
              {saving ? "Salvataggio..." : "Aggiungi/Aggiorna"}
            </button>
          </div>
        </div>

        {/* Lista membri */}
        {loading ? (
          <p className="helper" style={{ marginTop: 16 }}>Caricamento membri...</p>
        ) : memberships.length === 0 ? (
          <p className="helper" style={{ marginTop: 16 }}>Nessun membro configurato</p>
        ) : (
          <div className="stack-sm" style={{ marginTop: 16 }}>
            {memberships.map((m) => (
              <div key={m.id} className="card glass">
                <div className="card-body">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                    <div className="stack-xs" style={{ flex: 1 }}>
                      <h3 className="h5" style={{ margin: 0 }}>{m.email}</h3>
                      <p className="helper" style={{ margin: 0 }}>@{m.username}</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                        {m.roles.map((role) => (
                          <span key={role} className="badge" style={{ fontSize: 11 }}>
                            {role}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      className="btn"
                      onClick={() => removeMembership(m.userId)}
                      disabled={removingUserId === m.userId}
                      style={{ color: "var(--danger, #ff4444)" }}
                    >
                      {removingUserId === m.userId ? "Rimozione..." : "Rimuovi"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
