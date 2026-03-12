"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AffiliationRowActions({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState<"approve" | "reject" | null>(null);

  async function handleApprove() {
    if (process.env.NODE_ENV !== "production") {
      console.log("[AffiliationRowActions] Approve clicked, requestId:", requestId);
    }
    setLoading("approve");
    try {
      const res = await fetch(`/api/admin/affiliations/${requestId}/approve`, {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) router.refresh();
    } finally {
      setLoading(null);
    }
  }

  async function handleReject() {
    setLoading("reject");
    try {
      const res = await fetch(`/api/admin/affiliations/${requestId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        credentials: "include",
      });
      if (res.ok) router.refresh();
    } finally {
      setLoading(null);
    }
  }

  return (
    <span style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
      <button
        type="button"
        className="btn small"
        onClick={handleApprove}
        disabled={loading !== null}
      >
        {loading === "approve" ? "…" : "Approva"}
      </button>
      <button
        type="button"
        className="btn small"
        onClick={handleReject}
        disabled={loading !== null}
      >
        {loading === "reject" ? "…" : "Rifiuta"}
      </button>
    </span>
  );
}
