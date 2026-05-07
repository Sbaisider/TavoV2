"use client";

import { useEffect, useState } from "react";
import styles from "../account.module.css";

const STORAGE_KEY = "tavo-notifications-prefs";

type Channel = "email" | "push";
type Category =
  | "security"
  | "club_activity"
  | "reservations"
  | "product_updates"
  | "marketing";

type Prefs = Record<Category, Record<Channel, boolean>>;

const DEFAULT_PREFS: Prefs = {
  security: { email: true, push: true },
  club_activity: { email: true, push: true },
  reservations: { email: true, push: true },
  product_updates: { email: true, push: false },
  marketing: { email: false, push: false },
};

const CATEGORIES: { id: Category; label: string; desc: string }[] = [
  {
    id: "security",
    label: "Sicurezza",
    desc: "Login da nuovi dispositivi, modifiche alla password o ai metodi di accesso. Sempre consigliato.",
  },
  {
    id: "club_activity",
    label: "Attività dei locali",
    desc: "Aggiornamenti operativi sui club a cui sei collegato (eventi, richieste, modifiche al team).",
  },
  {
    id: "reservations",
    label: "Prenotazioni e liste PR",
    desc: "Conferme, modifiche o cancellazioni di prenotazioni e liste in cui sei coinvolto.",
  },
  {
    id: "product_updates",
    label: "Aggiornamenti prodotto",
    desc: "Novità, nuove funzionalità e cambi importanti su Tavò.",
  },
  {
    id: "marketing",
    label: "Marketing e offerte",
    desc: "Promozioni, suggerimenti e contenuti pensati per chi gestisce locali.",
  },
];

function readPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    // Merge per nuovi categorie/canali futuri
    const merged: Prefs = { ...DEFAULT_PREFS };
    for (const cat of Object.keys(DEFAULT_PREFS) as Category[]) {
      merged[cat] = {
        email: parsed[cat]?.email ?? DEFAULT_PREFS[cat].email,
        push: parsed[cat]?.push ?? DEFAULT_PREFS[cat].push,
      };
    }
    return merged;
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePrefs(p: Prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* no-op */
  }
}

export default function NotificheClient() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [mounted, setMounted] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    setPrefs(readPrefs());
    setMounted(true);
  }, []);

  function toggle(cat: Category, ch: Channel) {
    setPrefs((p) => {
      const next = { ...p, [cat]: { ...p[cat], [ch]: !p[cat][ch] } };
      writePrefs(next);
      setSavedAt(Date.now());
      return next;
    });
  }

  return (
    <>
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Notifiche</span>
        <h1 className={styles.contentTitle}>Preferenze notifiche</h1>
        <p className={styles.contentLead}>
          Decidi cosa vuoi ricevere via email e via push (in app). Le scelte sono salvate sul dispositivo;
          la sincronizzazione lato server arriva con il sistema notifiche completo.
        </p>
      </header>

      <section className={styles.card} aria-label="Categorie">
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Categorie</h2>
            <p className={styles.cardDesc}>Le notifiche di sicurezza non possono essere completamente disattivate.</p>
          </div>
          {savedAt && mounted ? (
            <span className={`${styles.profileBadge} ${styles.profileBadgeOk}`}>
              <span className={styles.profileBadgeDot} />
              Salvato
            </span>
          ) : null}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          {CATEGORIES.map((c) => (
            <div key={c.id}>
              <div className={styles.toggleRow}>
                <div className={styles.toggleBody}>
                  <span className={styles.toggleLabel}>{c.label}</span>
                  <span className={styles.toggleDesc}>{c.desc}</span>
                </div>
                <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexShrink: 0 }}>
                  <ToggleLabeled
                    label="Email"
                    checked={mounted ? prefs[c.id].email : DEFAULT_PREFS[c.id].email}
                    onChange={() => toggle(c.id, "email")}
                  />
                  <ToggleLabeled
                    label="Push"
                    checked={mounted ? prefs[c.id].push : DEFAULT_PREFS[c.id].push}
                    onChange={() => toggle(c.id, "push")}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function ToggleLabeled({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", userSelect: "none" }}>
      <span style={{ fontSize: 11.5, color: "var(--muted)", fontWeight: 500, letterSpacing: "0.02em", textTransform: "uppercase" }}>
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onChange}
        className={styles.toggleSwitch}
        aria-label={`Attiva o disattiva notifiche ${label}`}
      />
    </label>
  );
}
