"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminLogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (res.ok) router.push("/accedi");
      else window.location.href = "/accedi";
    } catch {
      window.location.href = "/accedi";
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn small" onClick={logout} disabled={busy} aria-busy={busy}>
      {busy ? "Uscita…" : "Esci"}
    </button>
  );
}
