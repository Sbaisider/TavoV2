"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./club/club.module.css";

function IconAccount({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle cx="12" cy="9" r="3.35" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M5.2 19.2c0.85-3.35 3.35-5.45 6.8-5.45s5.95 2.1 6.8 5.45"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconChevronDown({ className }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 9l6 6 6-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconHub() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconBell() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22z"
        fill="currentColor"
        opacity="0.35"
      />
      <path
        d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconShield() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 22s8-4.35 8-11V5l-8-3-8 3v6c0 6.65 8 11 8 11z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type Props = {
  /** Nell’header hub mostra la voce «Customer Area»; nello shell club è nascosta (c’è nello switcher). */
  showPersonalSpace?: boolean;
  menuIdPrefix: "app" | "club";
};

export function ShellAccountMenu({ showPersonalSpace = false, menuIdPrefix }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuButtonId = `${menuIdPrefix}-account-menu-button`;
  const menuPanelId = `${menuIdPrefix}-account-menu-panel`;

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (res.ok) {
        router.push("/");
      } else {
        window.location.href = "/";
      }
    } catch {
      window.location.href = "/";
    } finally {
      setLoggingOut(false);
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className={styles.clubAccountMenuRoot}>
      <button
        type="button"
        className={`${styles.clubHeaderPill} ${styles.clubSpaceTrigger} ${open ? styles.clubSpaceTriggerOpen : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuPanelId}
        id={menuButtonId}
      >
        <span className={styles.clubSpaceTriggerIcon} aria-hidden>
          <IconAccount />
        </span>
        <span className={styles.clubAccountTriggerLabel}>Account</span>
        <span className={styles.clubSpaceTriggerChevron} aria-hidden>
          <IconChevronDown />
        </span>
      </button>
      {open ? (
        <div
          id={menuPanelId}
          role="menu"
          aria-labelledby={menuButtonId}
          className={`${styles.clubSpaceMenu} ${styles.clubAccountMenuPanel}`}
        >
          <div className={styles.clubSpaceMenuSection}>Il tuo account</div>
          {showPersonalSpace ? (
            <Link
              href="/app/personal"
              role="menuitem"
              className={styles.clubSpaceMenuItem}
              onClick={() => setOpen(false)}
            >
              <span className={styles.clubSpaceMenuItemIcon}>
                <IconAccount />
              </span>
              <span>Customer Area</span>
            </Link>
          ) : null}
          <Link href="/app" role="menuitem" className={styles.clubSpaceMenuItem} onClick={() => setOpen(false)}>
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconHub />
            </span>
            <span>Hub e spazi</span>
          </Link>
          <Link
            href="/app/notifiche"
            role="menuitem"
            className={styles.clubSpaceMenuItem}
            onClick={() => setOpen(false)}
          >
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconBell />
            </span>
            <span>Notifiche</span>
          </Link>

          <div className={styles.clubSpaceMenuDivider} />
          <div className={styles.clubSpaceMenuSection}>Accesso</div>
          <Link
            href="/impostazioni/sicurezza"
            role="menuitem"
            className={styles.clubSpaceMenuItem}
            onClick={() => setOpen(false)}
          >
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconShield />
            </span>
            <span>Sicurezza e 2FA</span>
          </Link>

          <div className={styles.clubSpaceMenuDivider} />
          <button
            type="button"
            role="menuitem"
            className={styles.clubSpaceMenuItem}
            onClick={handleLogout}
            disabled={loggingOut}
            aria-busy={loggingOut}
          >
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconLogout />
            </span>
            <span>{loggingOut ? "Uscita…" : "Esci dall’account"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
