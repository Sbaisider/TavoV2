"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FloorPlanTemplateEditor } from "@/components/floor-plan/FloorPlanTemplateEditor";
import type { FloorPlanDocument } from "@/lib/floorPlanDocument";
import { createEmptyDocument } from "@/lib/floorPlanDocument";
import styles from "../../../admin.module.css";

export default function EditFloorplanTemplatePage() {
  const params = useParams();
  const id = params?.id as string;
  const [template, setTemplate] = useState<{ name: string; canvasW: number; canvasH: number } | null>(null);
  const [doc, setDoc] = useState<FloorPlanDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      fetch(`/api/admin/floorplan-templates/${id}`, { credentials: "same-origin" }).then((r) => r.json()),
      fetch(`/api/admin/floorplan-templates/${id}/document`, { credentials: "same-origin" }).then((r) => r.json()),
    ]).then(([metaRes, docRes]) => {
      if (metaRes?.ok && metaRes?.data) setTemplate(metaRes.data);
      if (docRes?.ok && docRes?.data) setDoc(docRes.data);
      else if (metaRes?.ok && metaRes?.data) setDoc(createEmptyDocument(metaRes.data.canvasW, metaRes.data.canvasH));
      if (!metaRes?.ok) setError(metaRes?.error?.message ?? "Template non trovato");
    }).finally(() => setLoading(false));
  }, [id]);

  const handleSave = async (nextDoc: FloorPlanDocument) => {
    const res = await fetch(`/api/admin/floorplan-templates/${id}/document`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nextDoc),
      credentials: "same-origin",
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data?.error?.message ?? "Salvataggio fallito");
    }
  };

  if (loading || !id) return <p className={styles.pageDesc}>Caricamento…</p>;
  if (error || !template) return <p className={styles.pageDesc} style={{ color: "var(--error, #f87171)" }}>{error ?? "Template non trovato"}</p>;
  if (!doc) return <p className={styles.pageDesc}>Caricamento documento…</p>;

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
        <Link href="/app/admin/floorplan-templates" className="btn small">← Template</Link>
        <h1 className={styles.pageTitle} style={{ margin: 0 }}>Modifica: {template.name}</h1>
      </div>
      <div style={{ height: "calc(100vh - 220px)", minHeight: 500 }}>
        <FloorPlanTemplateEditor
          templateId={id}
          initialDocument={doc}
          onSave={handleSave}
        />
      </div>
    </>
  );
}
