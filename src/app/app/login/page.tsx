"use client";
import { useState } from "react";

export default function AppLogin() {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState<string|null>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: u, password: p, scope: "public" })
    });
    const j = await r.json();
    if (!r.ok || !j?.ok) { setErr("Login non valido."); return; }
    window.location.href = j.next || "/app";
  }

  return (
    <main style={{ padding: 24 }}>
      <h1>Login App</h1>
      <form onSubmit={go} className="grid gap-2" style={{ maxWidth: 360 }}>
        <input className="input" value={u} onChange={e=>setU(e.target.value)} placeholder="email o username" />
        <input className="input" type="password" value={p} onChange={e=>setP(e.target.value)} placeholder="password" />
        {err && <p className="text-red-400 text-sm">{err}</p>}
        <button className="btn btn-primary">Entra</button>
      </form>
    </main>
  );
}
