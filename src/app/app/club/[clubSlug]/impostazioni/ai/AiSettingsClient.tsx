"use client";

import { useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { TenantAiSettingsView } from "@/modules/core/ai/tenant-ai-settings.service";

function euro(cents: number | null): string {
  if (cents === null) return "illimitato";
  return `${(cents / 100).toFixed(2).replace(".", ",")} €`;
}

/**
 * TS-2.2 — Pannello Impostazioni AI: consenso G-07 (toggle owner-only),
 * budget e spesa del mese. Il controllo che conta è sempre lato server.
 */
export function AiSettingsClient({
  clubSlug,
  initial,
  canEdit,
}: {
  clubSlug: string;
  initial: TenantAiSettingsView;
  canEdit: boolean;
}) {
  const [view, setView] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggleConsent() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/ai-settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ allowExternalConfidential: !view.allowExternalConfidential }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(
          typeof json?.error?.message === "string"
            ? json.error.message
            : "Errore durante il salvataggio"
        );
        return;
      }
      setView(json.data as TenantAiSettingsView);
    } finally {
      setSaving(false);
    }
  }

  const pct =
    view.budgetCents !== null && view.budgetCents > 0
      ? Math.min(100, Math.round((view.spentThisMonthCents / view.budgetCents) * 100))
      : null;

  return (
    <section>
      <h1 className={styles.pageTitle}>Impostazioni AI</h1>

      <div className={styles.card} style={{ marginBottom: 16 }}>
        <h2 style={{ marginTop: 0 }}>Stato</h2>
        <p>
          Funzioni AI del piano:{" "}
          <strong>{view.planAiEnabled ? "incluse" : "non incluse"}</strong>
          {" · "}
          Interruttore del club: <strong>{view.aiEnabled ? "attivo" : "spento"}</strong>
        </p>
        <p>
          Budget mensile: <strong>{euro(view.budgetCents)}</strong> (modalità{" "}
          {view.budgetMode === "hard" ? "blocco al limite" : "solo avviso"})
          {" · "}
          Speso questo mese: <strong>{euro(view.spentThisMonthCents)}</strong>
          {pct !== null ? ` (${pct}%)` : null}
        </p>
      </div>

      <div className={styles.card}>
        <h2 style={{ marginTop: 0 }}>Consenso invio dati al provider AI</h2>
        <p>
          L&apos;OCR delle bolle invia l&apos;immagine del documento (che contiene dati del
          fornitore: P.IVA, IBAN, recapiti) a un provider AI esterno (Anthropic, server
          extra-UE — vedi l&apos;informativa privacy). Senza questo consenso l&apos;OCR resta
          disattivato e i carichi si inseriscono a mano.
        </p>
        <p>
          Stato:{" "}
          <strong>
            {view.allowExternalConfidential
              ? `concesso il ${view.externalConsentAt ? new Date(view.externalConsentAt).toLocaleString("it-IT") : "—"}`
              : "non concesso"}
          </strong>
        </p>
        {canEdit ? (
          <button
            type="button"
            className={styles.orderCtaButton}
            onClick={toggleConsent}
            disabled={saving}
            aria-busy={saving}
          >
            {saving
              ? "Salvataggio…"
              : view.allowExternalConfidential
                ? "Revoca il consenso"
                : "Concedi il consenso"}
          </button>
        ) : (
          <p style={{ opacity: 0.7 }}>Solo l&apos;owner del club può modificare il consenso.</p>
        )}
        {error ? <p style={{ color: "var(--danger, #e5484d)" }}>{error}</p> : null}
      </div>
    </section>
  );
}
