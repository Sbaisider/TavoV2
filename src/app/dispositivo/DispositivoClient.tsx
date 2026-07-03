"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Operator = { userId: string; displayName: string; role: string };

const ROLE_LABELS: Record<string, string> = {
  owner: "Titolare",
  admin: "Amministratore",
  manager: "Manager",
  staff: "Staff",
  cambusa: "Cambusa",
  cassa: "Cassa",
  pr: "PR",
};

function readError(json: { error?: string | { message?: string } } | null): string {
  const err = json?.error;
  if (typeof err === "object" && err?.message) return err.message;
  if (typeof err === "string") return err;
  return "Errore";
}

const wrap: React.CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 24,
  background: "var(--bg, #0b0a08)",
};

const card: React.CSSProperties = {
  width: "100%",
  maxWidth: 520,
  background: "var(--surface, #161310)",
  border: "1px solid var(--line, #2a2620)",
  borderRadius: 18,
  padding: 28,
};

const accentBtn: React.CSSProperties = {
  padding: "12px 20px",
  borderRadius: 12,
  border: "none",
  background: "var(--accent, #f5b921)",
  color: "#1a1a1a",
  fontWeight: 700,
  fontSize: 16,
  cursor: "pointer",
};

export function DispositivoClient({ state }: { state: "pair" | "lock" }) {
  if (state === "pair") return <PairView />;
  return <LockView />;
}

function PairView() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/devices/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        router.refresh();
        return;
      }
      setError(readError(json));
    } catch {
      setError("Errore di connessione.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={wrap}>
      <div style={card}>
        <h1 style={{ marginTop: 0, color: "var(--text, #f5f0e6)" }}>Abbina dispositivo</h1>
        <p style={{ color: "var(--muted, #9a9082)" }}>
          Inserisci il codice di abbinamento generato dal gestore nella sezione <strong>Team → Dispositivi</strong>.
        </p>
        {error ? <p style={{ color: "#f8b4b4" }}>{error}</p> : null}
        <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="CODICE"
            autoFocus
            style={{
              padding: "14px 16px",
              fontSize: 22,
              letterSpacing: 3,
              textAlign: "center",
              borderRadius: 12,
              border: "1px solid var(--line, #2a2620)",
              background: "var(--bg-elev, #1f1a14)",
              color: "var(--text, #f5f0e6)",
            }}
          />
          <button type="submit" style={accentBtn} disabled={loading || !code.trim()}>
            {loading ? "Abbinamento…" : "Abbina"}
          </button>
        </form>
      </div>
    </div>
  );
}

function LockView() {
  const router = useRouter();
  const [operators, setOperators] = useState<Operator[]>([]);
  const [loadingOps, setLoadingOps] = useState(true);
  const [selected, setSelected] = useState<Operator | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const loadOperators = useCallback(async () => {
    setLoadingOps(true);
    try {
      const res = await fetch("/api/devices/operators", { credentials: "include", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) setOperators(json.data.operators as Operator[]);
      else if (res.status === 401) router.refresh(); // device revocato/scaduto → torna al pairing
    } finally {
      setLoadingOps(false);
    }
  }, [router]);

  useEffect(() => {
    void loadOperators();
  }, [loadOperators]);

  async function unlock() {
    if (!selected || pin.length < 4) return;
    setUnlocking(true);
    setError(null);
    try {
      const res = await fetch("/api/devices/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffUserId: selected.userId, pin }),
        credentials: "include",
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) {
        router.push(json.data.redirectTo as string);
        router.refresh();
        return;
      }
      setError(readError(json));
      setPin("");
    } catch {
      setError("Errore di connessione.");
    } finally {
      setUnlocking(false);
    }
  }

  function press(d: string) {
    setError(null);
    setPin((p) => (p.length >= 6 ? p : p + d));
  }

  if (!selected) {
    return (
      <div style={wrap}>
        <div style={card}>
          <h1 style={{ marginTop: 0, color: "var(--text, #f5f0e6)" }}>Chi sei?</h1>
          <p style={{ color: "var(--muted, #9a9082)" }}>Seleziona il tuo profilo per iniziare il turno.</p>
          {loadingOps ? (
            <p style={{ color: "var(--muted, #9a9082)" }}>Caricamento…</p>
          ) : operators.length === 0 ? (
            <p style={{ color: "var(--muted, #9a9082)" }}>
              Nessun operatore configurato. Chiedi al gestore di crearne uno in Team → Operatori.
            </p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 12 }}>
              {operators.map((op) => (
                <button
                  key={op.userId}
                  type="button"
                  onClick={() => {
                    setSelected(op);
                    setPin("");
                    setError(null);
                  }}
                  style={{
                    padding: "18px 12px",
                    borderRadius: 14,
                    border: "1px solid var(--line, #2a2620)",
                    background: "var(--bg-elev, #1f1a14)",
                    color: "var(--text, #f5f0e6)",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: 16, fontWeight: 600 }}>{op.displayName}</div>
                  <div style={{ fontSize: 12, color: "var(--muted, #9a9082)" }}>{ROLE_LABELS[op.role] ?? op.role}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  return (
    <div style={wrap}>
      <div style={card}>
        <button
          type="button"
          onClick={() => {
            setSelected(null);
            setPin("");
            setError(null);
          }}
          style={{ background: "none", border: "none", color: "var(--muted, #9a9082)", cursor: "pointer", fontSize: 14, padding: 0 }}
        >
          ← Cambia profilo
        </button>
        <h1 style={{ margin: "8px 0 4px", color: "var(--text, #f5f0e6)" }}>{selected.displayName}</h1>
        <p style={{ marginTop: 0, color: "var(--muted, #9a9082)" }}>Inserisci il PIN.</p>

        <div style={{ display: "flex", gap: 10, justifyContent: "center", margin: "16px 0" }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <span
              key={i}
              style={{
                width: 14,
                height: 14,
                borderRadius: "50%",
                background: i < pin.length ? "var(--accent, #f5b921)" : "transparent",
                border: "2px solid var(--line, #3a342a)",
              }}
            />
          ))}
        </div>
        {error ? <p style={{ color: "#f8b4b4", textAlign: "center" }}>{error}</p> : null}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          {keys.map((k, i) =>
            k === "" ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                type="button"
                onClick={() => (k === "⌫" ? setPin((p) => p.slice(0, -1)) : press(k))}
                style={{
                  padding: "18px 0",
                  fontSize: 22,
                  borderRadius: 12,
                  border: "1px solid var(--line, #2a2620)",
                  background: "var(--bg-elev, #1f1a14)",
                  color: "var(--text, #f5f0e6)",
                  cursor: "pointer",
                }}
              >
                {k}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          onClick={() => void unlock()}
          disabled={pin.length < 4 || unlocking}
          style={{ ...accentBtn, width: "100%", marginTop: 16, opacity: pin.length < 4 || unlocking ? 0.5 : 1 }}
        >
          {unlocking ? "Sblocco…" : "Sblocca turno"}
        </button>
      </div>
    </div>
  );
}
