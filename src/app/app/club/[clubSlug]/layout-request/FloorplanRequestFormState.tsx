"use client";

import { useState } from "react";
import styles from "@/modules/club/ui/club.module.css";

export type LocationOption = { id: string; name: string };

type Props = {
  clubSlug: string;
  locations: LocationOption[];
  onSuccess: () => void | Promise<void>;
};

export function FloorplanRequestFormState({ clubSlug, locations, onSuccess }: Props) {
  const [locationId, setLocationId] = useState("");
  const [noteFromUser, setNoteFromUser] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/floorplan-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...(locationId.trim() ? { locationId: locationId.trim() } : {}),
          ...(noteFromUser.trim() ? { noteFromUser: noteFromUser.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        setLocationId("");
        setNoteFromUser("");
        await onSuccess();
        return;
      }
      const msg =
        typeof data?.error === "object" && data.error?.message
          ? data.error.message
          : typeof data?.error === "string"
            ? data.error
            : "Impossibile inviare la richiesta.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      id="floorplan-request-form"
      className={`panel ${styles.card}`}
      style={{ maxWidth: "32rem", scrollMarginTop: "var(--space-4)" }}
    >
      <form className={styles.formStack} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <label htmlFor="fp-req-location" className={styles.fieldLabel}>
            Sede (opzionale)
          </label>
          <select
            id="fp-req-location"
            className={styles.fieldSelect}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
          >
            <option value="">Nessuna / da definire</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor="fp-req-note" className={styles.fieldLabel}>
            Note (opzionale)
          </label>
          <textarea
            id="fp-req-note"
            className={styles.fieldTextarea}
            value={noteFromUser}
            onChange={(e) => setNoteFromUser(e.target.value)}
            rows={4}
            placeholder="Indicazioni per il team Tavò…"
          />
        </div>
        {error && <p style={{ color: "var(--error, #ef4444)", fontSize: 14 }}>{error}</p>}
        <button type="submit" className="btn primary" disabled={loading}>
          {loading ? "Invio in corso…" : "Invia richiesta"}
        </button>
      </form>
    </div>
  );
}
