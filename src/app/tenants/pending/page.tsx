"use client";

import Link from "next/link";

export default function TenantPendingPage() {
  return (
    <main className="container" style={{ padding: "64px 16px" }}>
      <div className="glass" style={{ maxWidth: 720, margin: "0 auto", padding: 24 }}>
        <h1 className="h1" style={{ marginTop: 0 }}>Richiesta inviata</h1>
        <p className="lead" style={{ margin: 0 }}>
          La tua discoteca è in attesa di approvazione. Riceverai una mail quando sarà pronta.
        </p>

        <div style={{ height: 24 }} />

        <div className="spinner" aria-label="Attesa verifica" />

        <div style={{ height: 24 }} />

        <p className="small" style={{ opacity: 0.85 }}>
          Se hai dubbi: <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>.
        </p>

        <div style={{ height: 8 }} />

        <Link href="/" className="btn">Torna alla home</Link>
      </div>

      <style jsx>{`
        .spinner {
          width: 48px; height: 48px; border: 4px solid rgba(255,255,255,.2);
          border-top-color: rgba(255,255,255,.9); border-radius: 50%;
          animation: spin 1s linear infinite; margin: 0 auto;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </main>
  );
}
