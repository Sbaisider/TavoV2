"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../admin.module.css";

type ModuleRow = { moduleKey: string; status: string };
type OverrideRow = {
  id: string;
  featureKey: string;
  enabled: boolean | null;
  limitValue: number | null;
  reason: string | null;
};

type Props = {
  tenantId: string;
  initialStatus: string;
  initialPlan: string;
  initialModules: ModuleRow[];
  initialOverrides: OverrideRow[];
  plans: { code: string; name: string }[];
  moduleKeys: string[];
};

const TENANT_STATUSES = ["trial", "active", "past_due", "suspended", "cancelled"];
const MODULE_STATUSES = ["active", "trial", "suspended", "disabled"];

/**
 * Console tenant (TS-1.1): tutte le modifiche passano da PATCH
 * /api/admin/tenants/[id], che valida contro il registro e scrive l'audit.
 */
export function TenantDetailClient({
  tenantId,
  initialStatus,
  initialPlan,
  initialModules,
  initialOverrides,
  plans,
  moduleKeys,
}: Props) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [plan, setPlan] = useState(initialPlan);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ovKey, setOvKey] = useState("");
  const [ovEnabled, setOvEnabled] = useState<"" | "true" | "false">("");
  const [ovLimit, setOvLimit] = useState("");
  const [ovReason, setOvReason] = useState("");

  const moduleStatus = (key: string) =>
    initialModules.find((m) => m.moduleKey === key)?.status ?? "disabled";

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tenants/${encodeURIComponent(tenantId)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json?.error?.message ?? `Errore (${res.status})`);
        return;
      }
      router.refresh();
    } catch {
      setError("Errore di rete");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: "var(--space-5, 20px)", maxWidth: 720 }}>
      {error && <p style={{ color: "var(--color-danger, #e5484d)" }}>{error}</p>}

      <section>
        <h2>Stato e piano</h2>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label>
            Stato{" "}
            <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={saving}>
              {TENANT_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Piano{" "}
            <select value={plan} onChange={(e) => setPlan(e.target.value)} disabled={saving}>
              {!plans.some((p) => p.code === plan) && <option value={plan}>{plan} (fuori registro)</option>}
              {plans.map((p) => (
                <option key={p.code} value={p.code}>{p.code}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn small"
            disabled={saving}
            onClick={() => void patch({ status, plan })}
          >
            Salva
          </button>
        </div>
      </section>

      <section>
        <h2>Moduli</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Modulo</th><th>Stato</th><th></th></tr>
            </thead>
            <tbody>
              {moduleKeys.map((key) => (
                <tr key={key}>
                  <td className={styles.tdMono}>{key}</td>
                  <td>{moduleStatus(key)}</td>
                  <td>
                    <select
                      defaultValue={moduleStatus(key)}
                      disabled={saving}
                      onChange={(e) => void patch({ modules: { [key]: e.target.value } })}
                    >
                      {MODULE_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>Override feature e limiti</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr><th>Chiave</th><th>Enabled</th><th>Limite</th><th>Motivo</th><th></th></tr>
            </thead>
            <tbody>
              {initialOverrides.length === 0 ? (
                <tr><td colSpan={5} className={styles.emptyState}>Nessun override.</td></tr>
              ) : (
                initialOverrides.map((o) => (
                  <tr key={o.id}>
                    <td className={styles.tdMono}>{o.featureKey}</td>
                    <td>{o.enabled === null ? "—" : o.enabled ? "sì" : "no"}</td>
                    <td>{o.limitValue ?? "—"}</td>
                    <td className={styles.tdMuted}>{o.reason ?? "—"}</td>
                    <td>
                      <button
                        type="button"
                        className="btn small"
                        disabled={saving}
                        onClick={() => void patch({ removeOverrideId: o.id })}
                      >
                        Rimuovi
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 12 }}>
          <input
            placeholder="chiave (es. locations.max)"
            value={ovKey}
            onChange={(e) => setOvKey(e.target.value)}
            disabled={saving}
          />
          <select value={ovEnabled} onChange={(e) => setOvEnabled(e.target.value as "" | "true" | "false")} disabled={saving}>
            <option value="">enabled: dal piano</option>
            <option value="true">enabled: sì</option>
            <option value="false">enabled: no</option>
          </select>
          <input
            placeholder="limite (vuoto = dal piano)"
            value={ovLimit}
            onChange={(e) => setOvLimit(e.target.value)}
            inputMode="numeric"
            disabled={saving}
            style={{ width: 160 }}
          />
          <input
            placeholder="motivo"
            value={ovReason}
            onChange={(e) => setOvReason(e.target.value)}
            disabled={saving}
          />
          <button
            type="button"
            className="btn small"
            disabled={saving || !ovKey.trim()}
            onClick={() =>
              void patch({
                setOverride: {
                  featureKey: ovKey.trim(),
                  enabled: ovEnabled === "" ? null : ovEnabled === "true",
                  limitValue: ovLimit.trim() === "" ? null : Number(ovLimit),
                  reason: ovReason,
                },
              }).then(() => {
                setOvKey(""); setOvEnabled(""); setOvLimit(""); setOvReason("");
              })
            }
          >
            Aggiungi override
          </button>
        </div>
      </section>
    </div>
  );
}
