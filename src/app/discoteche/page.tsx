import Link from "next/link";
import { DiscotecheClient } from "./DiscotecheClient";

export const metadata = {
  title: "Discoteche affiliate — Tavò",
  description: "Scopri i club affiliati a Tavò",
};

export default function DiscotechePage() {
  return (
    <div style={{ minHeight: "100vh", padding: "var(--space-8) var(--space-4)" }}>
      <div className="container" style={{ maxWidth: "var(--container)" }}>
        <header style={{ marginBottom: "var(--space-8)" }}>
          <Link href="/" className="nav-link small" style={{ marginBottom: "var(--space-4)", display: "inline-block" }}>
            ← Torna alla home
          </Link>
          <h1 className="h1">Discoteche affiliate</h1>
          <p className="lead" style={{ marginTop: "var(--space-3)", color: "var(--muted)" }}>
            Scopri i club su Tavò e le loro liste PR
          </p>
        </header>
        <DiscotecheClient />
      </div>
    </div>
  );
}
