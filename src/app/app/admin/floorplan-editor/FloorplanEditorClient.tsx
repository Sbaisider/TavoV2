"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FloorPlanTemplateEditor,
  type FloorPlanTemplateEditorHandle,
} from "@/components/floor-plan/FloorPlanTemplateEditor";
import { createEmptyDocument, type FloorPlanDocument } from "@/lib/floorPlanDocument";
import styles from "../admin.module.css";
import Link from "next/link";

export function FloorplanEditorClient({ layoutId }: { layoutId?: string }) {
  const editorRef = useRef<FloorPlanTemplateEditorHandle>(null);
  const isEditMode = Boolean(layoutId);
  const [newLayoutName, setNewLayoutName] = useState("");
  const [canvasW, setCanvasW] = useState(1920);
  const [canvasH, setCanvasH] = useState(1080);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [loadingLayout, setLoadingLayout] = useState(false);
  const [initialDoc, setInitialDoc] = useState<FloorPlanDocument | null>(null);
  const [editorKey, setEditorKey] = useState("global-create");

  const initialEditorDoc = useMemo(
    () => initialDoc ?? createEmptyDocument(canvasW, canvasH),
    [canvasW, canvasH, initialDoc]
  );

  useEffect(() => {
    if (!layoutId) {
      setInitialDoc(null);
      setEditorKey(`global-create-${canvasW}x${canvasH}`);
      return;
    }

    let cancelled = false;
    const run = async () => {
      setLoadingLayout(true);
      setCreateError(null);
      try {
        const res = await fetch(`/api/admin/global-floorplan-layouts/${encodeURIComponent(layoutId)}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const payload = (await res.json()) as {
          ok?: boolean;
          data?: { id: string; name: string; data: FloorPlanDocument };
          error?: { message?: string };
        };
        if (!res.ok || !payload?.ok || !payload.data) {
          if (!cancelled) setCreateError(payload?.error?.message ?? "Caricamento layout non riuscito");
          return;
        }
        if (cancelled) return;
        setNewLayoutName(payload.data.name);
        setCanvasW(payload.data.data.canvas.w);
        setCanvasH(payload.data.data.canvas.h);
        setInitialDoc(payload.data.data);
        setEditorKey(`global-edit-${payload.data.id}-${payload.data.data.canvas.w}x${payload.data.data.canvas.h}`);
      } finally {
        if (!cancelled) setLoadingLayout(false);
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [layoutId]);

  useEffect(() => {
    if (!layoutId) {
      setEditorKey(`global-create-${canvasW}x${canvasH}`);
    }
  }, [layoutId, canvasW, canvasH]);

  const handleCreateGlobalLayout = async () => {
    const name = newLayoutName.trim();
    if (!name) {
      setCreateError("Inserisci un nome per il layout.");
      return;
    }
    const doc = editorRef.current?.getDocument();
    if (!doc) {
      setCreateError("Editor non pronto.");
      return;
    }

    setCreateLoading(true);
    setCreateError(null);
    setCreateSuccess(null);
    try {
      const endpoint = isEditMode
        ? `/api/admin/global-floorplan-layouts/${encodeURIComponent(layoutId!)}`
        : "/api/admin/global-floorplan-layouts";
      const res = await fetch(endpoint, {
        method: isEditMode ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name, data: doc }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: { message?: string } };
      if (!res.ok || !data?.ok) {
        setCreateError(data?.error?.message ?? "Creazione non riuscita");
        return;
      }
      setCreateSuccess(
        isEditMode ? `Layout globale aggiornato: ${name}` : `Layout globale creato: ${name}`
      );
      if (!isEditMode) {
        setNewLayoutName("");
      }
    } finally {
      setCreateLoading(false);
    }
  };

  return (
    <div className={styles.editorRoot}>
      {/* Top bar Figma-style: back · nome piantina · save */}
      <div className={styles.editorTopBar}>
        <Link href="/app/admin/piantine" className={styles.editorTopBackBtn} aria-label="Torna a Piantine">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>

        <input
          className={styles.editorNameInput}
          value={newLayoutName}
          onChange={(e) => setNewLayoutName(e.target.value)}
          placeholder="Nome piantina…"
          maxLength={200}
          aria-label="Nome piantina"
        />

        <div className={styles.editorTopRight}>
          {createSuccess ? <span className={styles.editorSaveBadge}>✓ Salvato</span> : null}
          {createError ? <span className={styles.editorErrorBadge} role="alert">{createError}</span> : null}
          <button
            type="button"
            className={styles.editorSaveBtn}
            disabled={createLoading || loadingLayout}
            onClick={() => void handleCreateGlobalLayout()}
          >
            {createLoading ? "…" : isEditMode ? "Salva" : "Crea"}
          </button>
        </div>
      </div>

      {/* Canvas full-height */}
      <div className={styles.editorCanvasWrap}>
        <FloorPlanTemplateEditor
          key={editorKey}
          ref={editorRef}
          templateId={isEditMode ? layoutId : "global-create"}
          initialDocument={initialEditorDoc}
        />
        {loadingLayout ? (
          <div className={styles.editorLoading} aria-live="polite">Caricamento…</div>
        ) : null}
      </div>

      {/* Campi avanzati canvas W/H nascosti in un dettaglio collapsibile (raro uso) */}
      <details className={styles.editorAdvanced}>
        <summary>Dimensioni canvas</summary>
        <div className={styles.editorAdvancedRow}>
          <label className={styles.editorAdvancedField}>
            <span>W</span>
            <input
              type="number"
              value={canvasW}
              onChange={(e) => setCanvasW(Number(e.target.value) || 1920)}
              min={100}
              max={10000}
            />
          </label>
          <label className={styles.editorAdvancedField}>
            <span>H</span>
            <input
              type="number"
              value={canvasH}
              onChange={(e) => setCanvasH(Number(e.target.value) || 1080)}
              min={100}
              max={10000}
            />
          </label>
        </div>
      </details>
    </div>
  );
}
