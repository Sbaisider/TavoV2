"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../../personal.module.css";

export function JoinListButton({
  prListId,
  alreadyJoined,
}: {
  prListId: string;
  alreadyJoined: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(alreadyJoined);
  const [error, setError] = useState<string | null>(null);

  async function handleJoin() {
    if (loading || done) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/me/pr-list-entries", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prListId, pax: 1 }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message?: string } };
      if (res.ok && json.ok) {
        setDone(true);
        router.refresh();
      } else {
        setError(json.error?.message || "Iscrizione non riuscita");
      }
    } catch {
      setError("Errore di rete, riprova");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return <span className={styles.btnDone}>✓ Iscritto</span>;
  }

  return (
    <div className={styles.joinWrap}>
      <button type="button" className={styles.btnPrimary} onClick={handleJoin} disabled={loading}>
        {loading ? "…" : "Iscriviti"}
      </button>
      {error ? <span className={styles.joinError}>{error}</span> : null}
    </div>
  );
}
