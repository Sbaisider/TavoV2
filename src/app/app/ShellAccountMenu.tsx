"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./club/club.module.css";

function IconUser() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="9" r="3.35" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.2 19.2c0.85-3.35 3.35-5.45 6.8-5.45s5.95 2.1 6.8 5.45" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function IconShield() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 22s8-4.35 8-11V5l-8-3-8 3v6c0 6.65 8 11 8 11z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function IconBell() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22z" fill="currentColor" opacity="0.45" />
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconSliders() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 6h12M4 12h7M4 18h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="18" cy="6" r="2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="13" cy="12" r="2" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="18" r="2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function IconLock() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 11V7a4 4 0 018 0v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconLogout() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevronDown({ className }: { className?: string }) {
  return (
    <svg className={className} width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type Me = {
  user: { id: string; email: string; displayName: string };
  emailVerified: boolean;
};

function getInitials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0]?.[0] ?? "").toUpperCase() || "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return (first + last).toUpperCase();
}

type Props = {
  /** Nell'header club mostra anche la voce "Customer Area" — nell'hub e' gia' nello switcher. */
  showPersonalSpace?: boolean;
  menuIdPrefix: "app" | "club";
};

export function ShellAccountMenu({ showPersonalSpace = false, menuIdPrefix }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuButtonId = `${menuIdPrefix}-account-menu-button`;
  const menuPanelId = `${menuIdPrefix}-account-menu-panel`;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { credentials: "include" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j?.ok && j?.data) setMe({ user: j.data.user, emailVerified: j.data.emailVerified });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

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

  const initials = getInitials(me?.user.displayName ?? "");
  const displayName = me?.user.displayName ?? "Account";
  const email = me?.user.email ?? "";

  return (
    <div ref={containerRef} className={styles.clubAccountMenuRoot}>
      <button
        type="button"
        className={`${styles.navAccountTrigger} ${open ? styles.navAccountTriggerOpen : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuPanelId}
        aria-label={`Menu account di ${displayName}`}
        id={menuButtonId}
      >
        <span className={styles.navAccountAvatar} aria-hidden>
          {initials}
        </span>
        <span className={styles.navPillChevron} aria-hidden>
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
          {/* Header con avatar + nome + email */}
          <div className={styles.navAccountHeader}>
            <span className={styles.navAccountHeaderAvatar} aria-hidden>
              {initials}
            </span>
            <div className={styles.navAccountHeaderText}>
              <span className={styles.navAccountHeaderName}>{displayName}</span>
              {email ? <span className={styles.navAccountHeaderEmail}>{email}</span> : null}
            </div>
          </div>

          <div className={styles.clubSpaceMenuDivider} />

          {showPersonalSpace ? (
            <Link
              href="/app/personal"
              role="menuitem"
              className={styles.clubSpaceMenuItem}
              onClick={() => setOpen(false)}
            >
              <span className={styles.clubSpaceMenuItemIcon}>
                <IconUser />
              </span>
              <span>Customer Area</span>
            </Link>
          ) : null}

          <Link href="/app/account" role="menuitem" className={styles.clubSpaceMenuItem} onClick={() => setOpen(false)}>
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconUser />
            </span>
            <span>Profilo</span>
          </Link>

          <Link href="/app/account/sicurezza" role="menuitem" className={styles.clubSpaceMenuItem} onClick={() => setOpen(false)}>
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconShield />
            </span>
            <span>Sicurezza e 2FA</span>
          </Link>

          <Link href="/app/account/notifiche" role="menuitem" className={styles.clubSpaceMenuItem} onClick={() => setOpen(false)}>
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconBell />
            </span>
            <span>Notifiche</span>
          </Link>

          <Link href="/app/account/aspetto" role="menuitem" className={styles.clubSpaceMenuItem} onClick={() => setOpen(false)}>
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconSliders />
            </span>
            <span>Aspetto</span>
          </Link>

          <Link href="/app/account/privacy" role="menuitem" className={styles.clubSpaceMenuItem} onClick={() => setOpen(false)}>
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconLock />
            </span>
            <span>Privacy e dati</span>
          </Link>

          <div className={styles.clubSpaceMenuDivider} />
          <button
            type="button"
            role="menuitem"
            className={`${styles.clubSpaceMenuItem} ${styles.clubSpaceMenuItemDanger}`}
            onClick={handleLogout}
            disabled={loggingOut}
            aria-busy={loggingOut}
          >
            <span className={styles.clubSpaceMenuItemIcon}>
              <IconLogout />
            </span>
            <span>{loggingOut ? "Uscita…" : "Esci dall'account"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
