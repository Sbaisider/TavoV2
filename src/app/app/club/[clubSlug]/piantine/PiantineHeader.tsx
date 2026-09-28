"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";

type LocationItem = { id: string; name: string };

/**
 * Header pagina Piantine: titolo + bottone "Richiedi piantina" che apre un modale
 * con il form di richiesta. Sostituisce la pagina dedicata /layout-request.
 */
export function PiantineHeader({
  clubSlug,
  canManage,
  locations,
}: {
  clubSlug: string;
  canManage: boolean;
  locations: LocationItem[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={styles.dashHead}>
      <h1 className={styles.dashTitle}>Piantine</h1>
      {canManage ? (
        <button type="button" className={styles.pageCta} onClick={() => setOpen(true)}>
          <span aria-hidden style={{ fontSize: 16, lineHeight: 1, fontWeight: 700 }}>＋</span>
          <span>Richiedi piantina</span>
        </button>
      ) : null}
      {open ? (
        <RequestModal clubSlug={clubSlug} locations={locations} onClose={() => setOpen(false)} />
      ) : null}
    </div>
  );
}

/* ============================================================ Modal */

function RequestModal({
  clubSlug,
  locations,
  onClose,
}: {
  clubSlug: string;
  locations: LocationItem[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [locationId, setLocationId] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ESC + lock scroll
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/club/${encodeURIComponent(clubSlug)}/floorplan-requests`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: locationId || undefined,
          noteFromUser: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        onClose();
        router.refresh();
      } else {
        setError(data?.error?.message ?? "Errore nell'invio della richiesta");
      }
    } catch {
      setError("Errore di rete, riprova");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose} role="presentation">
      <div
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="floorplan-req-title"
      >
        <div className={styles.modalHead}>
          <div>
            <h3 id="floorplan-req-title" className={styles.modalTitle}>
              Richiedi piantina
            </h3>
            <p className={styles.modalSub}>Il team Tavò valuterà la richiesta</p>
          </div>
          <button type="button" className={styles.modalClose} onClick={onClose} aria-label="Chiudi">
            ✕
          </button>
        </div>

        <form onSubmit={submit} className={styles.modalBody}>
          <label className={styles.modalField}>
            <span className={styles.modalFieldLabel}>Sede (opzionale)</span>
            <select
              className={styles.modalFieldSelect}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">Nessuna / da definire</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.modalField}>
            <span className={styles.modalFieldLabel}>Note</span>
            <textarea
              className={styles.modalFieldTextarea}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="Indicazioni per il team Tavò…"
            />
          </label>

          {error ? <p className={styles.modalError}>{error}</p> : null}

          <div className={styles.modalFoot}>
            <button type="button" className={styles.btnGhost} onClick={onClose} disabled={loading}>
              Annulla
            </button>
            <button type="submit" className={styles.pageCta} disabled={loading}>
              {loading ? "Invio…" : "Invia richiesta"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
