// src/app/console/layout.tsx
import type { ReactNode } from "react";
import NavBack from "../NavBack";
import NavMenu from "../NavMenu";

export const metadata = { title: "Tavò Console", description: "Area gestionale" };

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="site-header">
        <div className="container navbar">
          <div className="nav-left">
            <NavBack />
          </div>
          <nav className="nav-center">
            <NavMenu />
          </nav>
          <div className="nav-right" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <a href="/" className="nav-link">Logout</a>
          </div>
        </div>
      </header>

      <div className="disco-bg" aria-hidden="true">
        <div className="layer" /><div className="flare" />
      </div>

      <main className="section">
        <div className="container stack">{children}</div>
      </main>
    </>
  );
}
