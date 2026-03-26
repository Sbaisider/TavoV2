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
    <section style={{ marginTop: "var(--space-6)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-3)",
          border: "1px solid var(--line)",
          borderRadius: 10,
          padding: "10px 12px",
          background: "#101625",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <Link href="/app/admin/floorplan-library" className="btn small">
            Back
          </Link>
          <div
            style={{
              fontSize: 12,
              color: "var(--muted)",
              border: "1px solid var(--line)",
              borderRadius: 999,
              padding: "3px 8px",
            }}
          >
            {isEditMode ? "Draft" : "New Draft"}
          </div>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            {createLoading ? "Salvataggio..." : createSuccess ? "Salvato" : "Editoriale"}
          </span>
        </div>
        <button
          type="button"
          className="btn primary"
          disabled={createLoading || loadingLayout}
          onClick={() => void handleCreateGlobalLayout()}
        >
          {createLoading ? (isEditMode ? "Aggiornamento..." : "Creazione...") : isEditMode ? "Aggiorna layout" : "Crea layout"}
        </button>
      </div>

      <div style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap", marginTop: "var(--space-4)" }}>
        <div className={styles.field} style={{ minWidth: 220 }}>
          <label className={styles.fieldLabel} htmlFor="newLayoutName">
            Nome layout
          </label>
          <input
            id="newLayoutName"
            className={styles.fieldInput}
            value={newLayoutName}
            onChange={(e) => setNewLayoutName(e.target.value)}
            placeholder="es. Standard sala"
            maxLength={200}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="canvasW">
            Larghezza canvas
          </label>
          <input
            id="canvasW"
            type="number"
            className={styles.fieldInput}
            style={{ maxWidth: 120 }}
            value={canvasW}
            onChange={(e) => setCanvasW(Number(e.target.value) || 1920)}
            min={100}
            max={10000}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="canvasH">
            Altezza canvas
          </label>
          <input
            id="canvasH"
            type="number"
            className={styles.fieldInput}
            style={{ maxWidth: 120 }}
            value={canvasH}
            onChange={(e) => setCanvasH(Number(e.target.value) || 1080)}
            min={100}
            max={10000}
          />
        </div>
      </div>

      {loadingLayout && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-4)" }}>
          Caricamento layout...
        </p>
      )}

      <div style={{ height: "min(70vh, 640px)", marginTop: "var(--space-4)" }}>
        <FloorPlanTemplateEditor
          key={editorKey}
          ref={editorRef}
          templateId={isEditMode ? layoutId : "global-create"}
          initialDocument={initialEditorDoc}
        />
      </div>

      {createError && (
        <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)" }} role="alert">
          {createError}
        </p>
      )}
      {createSuccess && (
        <p className={styles.pageDesc} style={{ color: "var(--success, #34d399)" }} role="status">
          {createSuccess}
        </p>
      )}
    </section>
  );
}
