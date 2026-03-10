"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AppHeader() {
  const pathname = usePathname();
  if (pathname?.startsWith("/app/admin")) return null;
  if (pathname?.startsWith("/app/club")) return null;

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
      <Link href="/" className="nav-link" style={{ fontWeight: 600 }}>
        Tavò
      </Link>
      <Link href="/accedi" className="btn small">
        Cambia account
      </Link>
    </header>
  );
}
