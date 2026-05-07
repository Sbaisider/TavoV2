"use client";

import { useEffect, useState } from "react";
import styles from "../account.module.css";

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

export default function AspettoClient() {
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
    <>
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Aspetto</span>
        <h1 className={styles.contentTitle}>Aspetto interfaccia</h1>
        <p className={styles.contentLead}>
          Scegli la densità informativa che preferisci. La preferenza è salvata su questo dispositivo.
        </p>
      </header>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Densità</h2>
            <p className={styles.cardDesc}>Comoda ha più aria; compatta mostra più righe a schermo.</p>
          </div>
        </div>

        <div className={styles.shortcutsGrid}>
          <DensityCard
            id="comoda"
            label="Comoda"
            desc="Font 14–16 px, padding ampio, tabelle aerate. Per chi entra saltuariamente."
            active={mounted && density === "comoda"}
            onClick={() => onSelect("comoda")}
          />
          <DensityCard
            id="compact"
            label="Compatta"
            desc="Font 13 px, padding ridotti, più righe a schermo. Per chi sta in console durante la serata."
            active={mounted && density === "compact"}
            onClick={() => onSelect("compact")}
          />
        </div>
      </section>
    </>
  );
}

function DensityCard({
  id,
  label,
  desc,
  active,
  onClick,
}: {
  id: string;
  label: string;
  desc: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={styles.shortcutCard}
      style={{
        cursor: "pointer",
        borderColor: active ? "color-mix(in srgb, var(--accent) 45%, var(--line))" : undefined,
        background: active ? "color-mix(in srgb, var(--accent) 6%, var(--bg-elev))" : undefined,
        boxShadow: active ? "0 0 0 3px rgba(245, 185, 33, 0.15)" : undefined,
        textAlign: "left",
        fontFamily: "inherit",
        color: "inherit",
      }}
      data-id={id}
    >
      <span className={styles.shortcutBody} style={{ flex: 1 }}>
        <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span className={styles.shortcutLabel}>{label}</span>
          {active ? (
            <span className={`${styles.profileBadge} ${styles.profileBadgeWarn}`} style={{ flexShrink: 0 }}>
              Attiva
            </span>
          ) : null}
        </span>
        <span className={styles.shortcutDesc}>{desc}</span>
      </span>
    </button>
  );
}
