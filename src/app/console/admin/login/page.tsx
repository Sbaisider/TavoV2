"use client";
import { useState, type FormEvent } from "react";

export default function AdminLoginPage() {
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null); setLoading(true);
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password, scope: "admin" })
      });
      const j = await r.json();
      if (!r.ok || !j?.ok) {
        setError(j?.error === "FORBIDDEN_SCOPE" ? "Accesso riservato agli admin." : "Credenziali non valide.");
        return;
      }
      window.location.href = j.next || "/console/admin";
    } catch {
      setError("Errore di rete.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ padding: 32 }}>
      <h1>Admin Login</h1>
      <form onSubmit={onSubmit} className="grid gap-3" style={{ maxWidth: 360 }}>
        <input className="input" placeholder="admin o email" value={username} onChange={e=>setU(e.target.value)} />
        <input className="input" placeholder="password" type="password" value={password} onChange={e=>setP(e.target.value)} />
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button className="btn btn-primary" disabled={loading || !username || !password}>{loading ? "Accesso…" : "Accedi"}</button>
      </form>
    </main>
  );
}
