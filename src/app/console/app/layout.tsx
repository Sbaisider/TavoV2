"use client";

import type { ReactNode } from "react";
import Link from "next/link";

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
      });
    } catch {
      // se la fetch fallisce non ci interessa, ripuliamo lato server al prossimo giro
    } finally {
      window.location.href = "/console/login";
    }
  }

  return (
    <main>
      {/* Sfondo disco come nel resto del sito */}
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      {/* NAVBAR Console */}
      <header className="site-header">
        <div className="container navbar">
          <div className="nav-left">
            <Link href="/" className="nav-logo">
              Tavò
            </Link>
            <span className="nav-pill">Console</span>
          </div>

          <nav className="nav-right">
            <Link href="/console/app" className="nav-link">
              Dashboard
            </Link>

            {/* selezione locale / discoteca */}
            <Link href="/console/select-tenant" className="nav-link">
              Seleziona locale
            </Link>

            <Link href="/console/account" className="nav-link">
              Account
            </Link>

            <Link href="/console/admin" className="nav-link">
              Admin
            </Link>

            <button
              type="button"
              className="nav-btn"
              onClick={handleLogout}
            >
              Logout
            </button>
          </nav>

          {/* Mobile menu */}
          <details className="nav-mobile">
            <summary aria-label="Menu">
              <span className="burger">
                <i />
                <i />
                <i />
              </span>
            </summary>
            <div className="overlay" aria-hidden />
            <div className="drawer glass">
              <Link href="/console/app" className="nav-link">
                Dashboard
              </Link>
              <Link href="/console/select-tenant" className="nav-link">
                Seleziona locale
              </Link>
              <Link href="/console/account" className="nav-link">
                Account
              </Link>
              <Link href="/console/admin" className="nav-link">
                Admin
              </Link>
              <button
                type="button"
                className="btn btn-primary"
                style={{ justifyContent: "center", marginTop: 12 }}
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          </details>
        </div>
      </header>

      {/* Contenuto */}
      <div
        className="container"
        style={{
          paddingTop: 96,
          paddingBottom: 48,
          position: "relative",
          zIndex: 1,
        }}
      >
        {children}
      </div>
    </main>
  );
}
