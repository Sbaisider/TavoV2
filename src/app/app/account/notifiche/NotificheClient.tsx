"use client";

import { useEffect, useState } from "react";
import styles from "../account.module.css";
import PushToggle from "./PushToggle";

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

function mergeWithDefaults(parsed: Partial<Prefs> | null | undefined): Prefs {
  const merged: Prefs = { ...DEFAULT_PREFS };
  for (const cat of Object.keys(DEFAULT_PREFS) as Category[]) {
    merged[cat] = {
      email: parsed?.[cat]?.email ?? DEFAULT_PREFS[cat].email,
      push: parsed?.[cat]?.push ?? DEFAULT_PREFS[cat].push,
    };
  }
  return merged;
}

/** Lettura legacy localStorage: usata solo come migrazione one-shot verso il server. */
function readLocalPrefs(): Prefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return mergeWithDefaults(JSON.parse(raw) as Partial<Prefs>);
  } catch {
    return null;
  }
}

async function fetchServerPrefs(): Promise<Prefs | null> {
  try {
    const res = await fetch("/api/me/notification-prefs", {
      credentials: "include",
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) return null;
    if (!json.data?.prefs) return null;
    return mergeWithDefaults(json.data.prefs as Partial<Prefs>);
  } catch {
    return null;
  }
}

async function pushServerPrefs(p: Prefs): Promise<boolean> {
  try {
    const res = await fetch("/api/me/notification-prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(p),
    });
    const json = await res.json().catch(() => null);
    return Boolean(res.ok && json?.ok);
  } catch {
    return false;
  }
}

export default function NotificheClient() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [mounted, setMounted] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Fonte: server. Se il server non ha nulla, migro le pref localStorage
      // legacy (one-shot) così le scelte fatte prima della persistenza backend
      // non vanno perse.
      const server = await fetchServerPrefs();
      if (cancelled) return;
      if (server) {
        setPrefs(server);
      } else {
        const local = readLocalPrefs();
        if (local) {
          setPrefs(local);
          void pushServerPrefs(local);
        }
      }
      setMounted(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggle(cat: Category, ch: Channel) {
    setPrefs((p) => {
      const next = { ...p, [cat]: { ...p[cat], [ch]: !p[cat][ch] } };
      // Cache locale come fallback offline; la verità sta sul server.
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* no-op */
      }
      void pushServerPrefs(next).then((ok) => {
        setSaveError(!ok);
        if (ok) setSavedAt(Date.now());
      });
      return next;
    });
  }

  return (
    <>
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Notifiche</span>
        <h1 className={styles.contentTitle}>Preferenze notifiche</h1>
        <p className={styles.contentLead}>
          Decidi cosa vuoi ricevere via email e via push (in app). Le scelte sono salvate sul tuo
          account e valgono su tutti i dispositivi.
        </p>
      </header>

      <PushToggle />

      <section className={styles.card} aria-label="Categorie">
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Categorie</h2>
            <p className={styles.cardDesc}>Le notifiche di sicurezza non possono essere completamente disattivate.</p>
          </div>
          {saveError ? (
            <span className={styles.profileBadge} role="alert" style={{ color: "#f87171" }}>
              <span className={styles.profileBadgeDot} />
              Errore di salvataggio
            </span>
          ) : savedAt && mounted ? (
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
