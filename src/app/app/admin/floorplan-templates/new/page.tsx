"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../../admin.module.css";

export default function NewFloorplanTemplatePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [canvasW, setCanvasW] = useState(1920);
  const [canvasH, setCanvasH] = useState(1080);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin/floorplan-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), canvasW, canvasH }),
        credentials: "same-origin",
      });
      const data = await res.json();
      if (data?.ok && data?.data?.id) {
        router.push(`/app/admin/floorplan-templates/${data.data.id}/edit`);
        return;
      }
      setError(data?.error?.message ?? data?.error ?? "Errore creazione");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Nuovo template piantina</h1>
      <form onSubmit={handleSubmit} className={styles.sectionStack} style={{ maxWidth: "28rem" }}>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="name">Nome</label>
          <input
            id="name"
            type="text"
            className={styles.fieldInput}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={120}
            placeholder="es. Sala principale"
          />
        </div>
        <div style={{ display: "flex", gap: "var(--space-4)" }}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="canvasW">Larghezza canvas</label>
            <input
              id="canvasW"
              type="number"
              className={styles.fieldInput}
              value={canvasW}
              onChange={(e) => setCanvasW(Number(e.target.value) || 1920)}
              min={100}
              max={10000}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor="canvasH">Altezza canvas</label>
            <input
              id="canvasH"
              type="number"
              className={styles.fieldInput}
              value={canvasH}
              onChange={(e) => setCanvasH(Number(e.target.value) || 1080)}
              min={100}
              max={10000}
            />
          </div>
        </div>
        {error && <p style={{ color: "var(--error, #f87171)" }}>{error}</p>}
        <button type="submit" className="btn primary" disabled={loading}>
          {loading ? "Creazione…" : "Crea e modifica"}
        </button>
      </form>
    </>
  );
}
