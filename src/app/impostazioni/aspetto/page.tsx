"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Density = "comoda" | "compact";

const STORAGE_KEY = "tavo-density";

function readDensity(): Density {
  if (typeof window === "undefined") return "comoda";
  try {
    return localStorage.getItem(STORAGE_KEY) === "compact" ? "compact" : "comoda";
  } catch {
    return "comoda";
  }
}

function writeDensity(d: Density) {
  try {
    if (d === "compact") localStorage.setItem(STORAGE_KEY, "compact");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (typeof document !== "undefined") {
    if (d === "compact") document.documentElement.setAttribute("data-density", "compact");
    else document.documentElement.removeAttribute("data-density");
  }
}

export default function AspettoPage() {
  const [density, setDensity] = useState<Density>("comoda");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setDensity(readDensity());
    setMounted(true);
  }, []);

  const onSelect = (d: Density) => {
    setDensity(d);
    writeDensity(d);
  };

  return (
    <main className="container" style={{ padding: "var(--space-8) var(--space-4)" }}>
      <div style={{ marginBottom: "var(--space-6)" }}>
        <Link href="/app" className="nav-link" style={{ color: "var(--muted)", fontSize: 13 }}>
          ← Torna all'app
        </Link>
      </div>

      <h1 className="h2" style={{ marginBottom: "var(--space-2)" }}>
        Aspetto
      </h1>
      <p className="lead" style={{ marginBottom: "var(--space-8)" }}>
        Scegli la densità informativa dell'interfaccia. La preferenza è salvata su questo
        dispositivo.
      </p>

      <div className="grid-2" style={{ gap: "var(--space-4)" }}>
        <button
          type="button"
          onClick={() => onSelect("comoda")}
          aria-pressed={mounted && density === "comoda"}
          style={{
            textAlign: "left",
            background: "var(--surface)",
            border:
              "1px solid " +
              (mounted && density === "comoda" ? "var(--accent)" : "var(--line)"),
            borderRadius: "var(--r-l)",
            padding: "var(--space-5) var(--space-6)",
            cursor: "pointer",
            color: "var(--text)",
            fontFamily: "inherit",
            transition: "border-color 0.15s, box-shadow 0.15s",
            boxShadow:
              mounted && density === "comoda"
                ? "0 0 0 3px rgba(245, 185, 33, 0.18)"
                : "none",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="h4">Comoda</span>
            {mounted && density === "comoda" ? (
              <span className="pill pill-accent">Attiva</span>
            ) : null}
          </div>
          <p className="small" style={{ marginTop: "var(--space-2)" }}>
            Font 14&ndash;16 px, padding ampio, tabelle aerate. Pensata per chi entra
            nell&apos;app saltuariamente.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelect("compact")}
          aria-pressed={mounted && density === "compact"}
          style={{
            textAlign: "left",
            background: "var(--surface)",
            border:
              "1px solid " +
              (mounted && density === "compact" ? "var(--accent)" : "var(--line)"),
            borderRadius: "var(--r-l)",
            padding: "var(--space-5) var(--space-6)",
            cursor: "pointer",
            color: "var(--text)",
            fontFamily: "inherit",
            transition: "border-color 0.15s, box-shadow 0.15s",
            boxShadow:
              mounted && density === "compact"
                ? "0 0 0 3px rgba(245, 185, 33, 0.18)"
                : "none",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="h4">Compatta</span>
            {mounted && density === "compact" ? (
              <span className="pill pill-accent">Attiva</span>
            ) : null}
          </div>
          <p className="small" style={{ marginTop: "var(--space-2)" }}>
            Font 13 px, padding ridotti, pi&ugrave; righe a schermo. Pensata per chi sta in
            console durante la serata.
          </p>
        </button>
      </div>
    </main>
  );
}
