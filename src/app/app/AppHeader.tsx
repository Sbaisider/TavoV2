"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { AppSpaceSwitcher } from "./AppSpaceSwitcher";

/** Page title for topbar (spec §4.5). Used when AppHeader is visible: /app, /app/personal, /app/notifiche. */
function getAppPageTitle(pathname: string | null): string {
  if (!pathname) return "Tavò";
  if (pathname === "/app") return "I tuoi spazi";
  if (pathname === "/app/personal") return "Spazio personale";
  if (pathname.startsWith("/app/notifiche")) return "Notifiche";
  return "Tavò";
}

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleCambiaAccount() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (res.ok) {
        router.push("/accedi");
      } else {
        window.location.href = "/accedi";
      }
    } catch {
      window.location.href = "/accedi";
    } finally {
      setLoggingOut(false);
    }
  }

  if (pathname?.startsWith("/app/admin")) return null;
  if (pathname?.startsWith("/app/club")) return null;

  const pageTitle = getAppPageTitle(pathname ?? null);

  return (
    <header
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "var(--space-4) var(--space-6)",
        borderBottom: "1px solid var(--line)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
        <Link href="/" className="nav-link" style={{ fontWeight: 600 }}>
          Tavò
        </Link>
        <AppSpaceSwitcher />
        <span
          style={{
            marginLeft: "var(--space-2)",
            paddingLeft: "var(--space-4)",
            borderLeft: "1px solid var(--line)",
            fontSize: "15px",
            fontWeight: 600,
            color: "var(--text)",
          }}
          aria-hidden
        >
          {pageTitle}
        </span>
      </div>
      <nav style={{ display: "flex", alignItems: "center", gap: "var(--space-4)" }}>
        <Link href="/app/notifiche" className="nav-link small">
          Notifiche
        </Link>
        <button
        type="button"
        className="btn small"
        onClick={handleCambiaAccount}
        disabled={loggingOut}
        aria-busy={loggingOut}
      >
        {loggingOut ? "Uscita…" : "Cambia account"}
      </button>
      </nav>
    </header>
  );
}
