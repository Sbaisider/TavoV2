"use client";

import { useState } from "react";
import styles from "@/modules/club/ui/club.module.css";

type DeviceRow = {
  id: string;
  name: string;
  paired: boolean;
  lastSeenAt: number | null;
  createdAt: number;
};

type Props = {
  clubSlug: string;
  initialDevices: DeviceRow[];
};

function readError(json: { error?: string | { message?: string } } | null): string {
  const err = json?.error;
  if (typeof err === "object" && err?.message) return err.message;
  if (typeof err === "string") return err;
  return "Errore";
}

export function TeamDevices({ clubSlug, initialDevices }: Props) {
  const [devices, setDevices] = useState<DeviceRow[]>(initialDevices);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [pairingCode, setPairingCode] = useState<string | null>(null);

  const base = `/api/club/${encodeURIComponent(clubSlug)}/devices`;

  async function reload() {
    const res = await fetch(base, { credentials: "include", cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) setDevices(json.data.devices as DeviceRow[]);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPairingCode(null);
    setCreating(true);
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        setName("");
        setShowForm(false);
        setPairingCode(json.data.pairingCode as string);
        await reload();
        return;
      }
      setError(readError(json));
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(d: DeviceRow) {
    if (!window.confirm(`Revocare il dispositivo "${d.name}"? Gli operatori attivi su di esso verranno disconnessi.`)) return;
    setError(null);
    setBusyKey(`revoke:${d.id}`);
    try {
      const res = await fetch(`${base}/${encodeURIComponent(d.id)}/revoke`, {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        await reload();
        return;
      }
      setError(readError(json));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section style={{ marginTop: "var(--space-8)" }}>
      <h2 className={styles.cardTitle} style={{ marginBottom: "var(--space-2)" }}>
        Dispositivi ({devices.length})
      </h2>
      <p className={styles.pageDesc} style={{ marginBottom: "var(--space-3)" }}>
        Tablet/palmari del locale. Crea un dispositivo, poi inserisci il codice su <strong>/dispositivo</strong> dal tablet per abbinarlo.
      </p>
      {error ? <p style={{ color: "#f8b4b4", fontSize: 14, margin: "0 0 var(--space-3)" }}>{error}</p> : null}

      {pairingCode ? (
        <div
          style={{
            border: "1px solid var(--accent)",
            borderRadius: "var(--r-m)",
            padding: "var(--space-3) var(--space-4)",
            marginBottom: "var(--space-3)",
            maxWidth: "32rem",
          }}
        >
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            Codice di abbinamento (valido 15 minuti, mostrato una sola volta):
          </p>
          <p style={{ margin: "var(--space-1) 0 0", fontSize: 28, fontWeight: 700, letterSpacing: 2, color: "var(--accent)" }}>
            {pairingCode}
          </p>
          <p style={{ margin: "var(--space-2) 0 0", fontSize: 13, color: "var(--muted)" }}>
            Apri <strong>/dispositivo</strong> sul tablet e inserisci questo codice.
          </p>
        </div>
      ) : null}

      {devices.length === 0 ? (
        <p className={styles.pageDesc}>Nessun dispositivo.</p>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, maxWidth: "40rem" }}>
          {devices.map((d) => (
            <li
              key={d.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "var(--space-3)",
                padding: "var(--space-2) var(--space-3)",
                background: "var(--surface)",
                borderRadius: "var(--r-m)",
                marginBottom: "var(--space-2)",
                fontSize: 14,
                flexWrap: "wrap",
              }}
            >
              <span>
                {d.name} ·{" "}
                <span style={{ color: d.paired ? "var(--accent)" : "var(--muted)" }}>
                  {d.paired ? "abbinato" : "in attesa di abbinamento"}
                </span>
                {d.lastSeenAt ? (
                  <span style={{ color: "var(--muted)" }}> · visto {new Date(d.lastSeenAt).toLocaleString("it-IT")}</span>
                ) : null}
              </span>
              <button
                type="button"
                className={styles.btnGhost}
                disabled={busyKey === `revoke:${d.id}`}
                onClick={() => void handleRevoke(d)}
                style={{ padding: "6px 12px", fontSize: 12.5 }}
              >
                Revoca
              </button>
            </li>
          ))}
        </ul>
      )}

      {!showForm ? (
        <button
          type="button"
          className={styles.pageCta}
          style={{ marginTop: "var(--space-3)" }}
          onClick={() => {
            setError(null);
            setShowForm(true);
          }}
        >
          <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>＋</span>
          <span>Nuovo dispositivo</span>
        </button>
      ) : (
        <form onSubmit={handleCreate} className={styles.formStack} style={{ marginTop: "var(--space-3)", maxWidth: "28rem" }}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="dev-name">Nome dispositivo</label>
            <input id="dev-name" type="text" className={styles.fieldInput} value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Cassa 1" required autoFocus />
          </div>
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <button type="submit" className={styles.pageCta} disabled={creating}>
              {creating ? "Creazione…" : "Crea dispositivo"}
            </button>
            <button type="button" className={styles.btnGhost} onClick={() => { setShowForm(false); setError(null); }}>
              Annulla
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
