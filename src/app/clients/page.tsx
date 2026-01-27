// src/app/clients/page.tsx
/*
Pagina dedicata per clienti: value prop, feature, CTA
TEST MANUALE:
1. Apri /clients: vedi hero, feature, CTA
2. Click "Vai all'app" -> /app
3. Click "Accedi" -> /app/login (fallback /console/login?mode=consumer)
*/
"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ClientsPage() {
  useEffect(() => {
    // Intersection Observer per animazioni reveal
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
          }
        });
      },
      { threshold: 0.08 }
    );
    document.querySelectorAll<HTMLElement>(".reveal").forEach((el) => io.observe(el));

    // Mobile menu close handler
    const details = document.querySelector<HTMLDetailsElement>("details.nav-mobile");
    if (details) {
      const close = () => {
        details.open = false;
      };
      details.querySelectorAll("a, button, .overlay").forEach((n) => {
        n.addEventListener("click", close);
      });
    }
  }, []);

  // Determina URL login cliente (fallback chain)
  const getClientLoginUrl = () => {
    // Prova /app/login, altrimenti /console/login?mode=consumer
    return "/app/login";
  };

  return (
    <main>
      {/* Sfondo disco */}
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      {/* HEADER STICKY */}
      <header className="site-header">
        <div className="container navbar">
          <div className="nav-left">
            <Link href="/hub" className="brand">
              <span>Tavò</span>
            </Link>
          </div>

          <nav className="nav-center">
            <Link href="/hub#scopri" className="nav-link">
              Scopri
            </Link>
            <Link href="/venues" className="nav-link">
              Per Locali
            </Link>
            <Link href="/clients" className="nav-link" style={{ color: "var(--accent)" }}>
              Per Clienti
            </Link>
          </nav>

          <div className="nav-right">
            <Link href={getClientLoginUrl()} className="nav-btn">
              Accedi
            </Link>
          </div>

          {/* Mobile menu */}
          <details className="nav-mobile">
            <summary aria-label="Apri menu">
              <span className="burger">
                <i />
                <i />
                <i />
              </span>
            </summary>
            <div className="overlay" aria-hidden />
            <div className="drawer glass">
              <Link href="/hub#scopri">Scopri</Link>
              <Link href="/venues">Per Locali</Link>
              <Link href="/clients">Per Clienti</Link>
              <hr style={{ borderColor: "var(--line)", margin: "12px 0" }} />
              <Link href={getClientLoginUrl()} className="btn btn-primary" style={{ justifyContent: "center" }}>
                Accedi
              </Link>
            </div>
          </details>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="hero">
        <div className="container">
          <div className="stack-lg" style={{ textAlign: "center", maxWidth: 980, margin: "0 auto" }}>
            <h1 className="h1">Trova la tua serata perfetta</h1>
            <p className="lead" style={{ maxWidth: 720, margin: "0 auto" }}>
              Esplora discoteche, scopri eventi esclusivi e acquista biglietti in pochi click. Tutto quello che ti serve per la tua serata.
            </p>
            <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", marginTop: 32 }}>
              <Link href="/app" className="btn btn-primary" style={{ minHeight: "52px", padding: "0 32px" }}>
                Vai all&apos;app
              </Link>
              <Link href={getClientLoginUrl()} className="btn" style={{ minHeight: "52px", padding: "0 32px" }}>
                Accedi
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* VALUE PROP */}
      <section className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Cosa puoi fare
          </h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <FeatureCard
              title="Esplora locali"
              text="Cerca tra le migliori discoteche della tua città. Filtra per zona, tipo di musica e caratteristiche del locale."
            />
            <FeatureCard
              title="Scopri eventi"
              text="Consulta i calendari degli eventi, leggi descrizioni dettagliate e scopri le date dei prossimi appuntamenti."
            />
            <FeatureCard
              title="Acquista biglietti"
              text="Compra biglietti online in modo sicuro e veloce. Scegli tra diverse tipologie e prezzi, tutto in pochi click."
            />
            <FeatureCard
              title="Gestisci ordini"
              text="Visualizza i tuoi ordini, controlla lo stato dei biglietti e accedi alle informazioni degli eventi acquistati."
            />
            <FeatureCard
              title="Liste PR e inviti"
              text="Accedi a liste PR esclusive e ricevi inviti per eventi speciali riservati ai membri."
            />
            <FeatureCard
              title="Senza registrazione"
              text="Esplora locali ed eventi senza dover creare un account. Registrati solo quando vuoi acquistare biglietti."
            />
          </div>
        </div>
      </section>

      {/* COME FUNZIONA */}
      <section className="section" style={{ backgroundColor: "var(--bg-elev)" }}>
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Come funziona
          </h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <StepCard
              step="1"
              title="Esplora"
              text="Cerca tra le discoteche disponibili, filtra per città o tipo di musica e scopri i prossimi eventi."
            />
            <StepCard
              step="2"
              title="Scegli"
              text="Leggi le descrizioni degli eventi, controlla date, orari e tipologie di biglietti disponibili."
            />
            <StepCard
              step="3"
              title="Acquista"
              text="Compra i biglietti online in modo sicuro. Ricevi la conferma e accedi all'evento con il tuo biglietto."
            />
          </div>
        </div>
      </section>

      {/* CTA FINALE */}
      <section className="section">
        <div className="container reveal">
          <div className="glass" style={{ padding: 48, textAlign: "center", maxWidth: 760, margin: "0 auto" }}>
            <div className="stack-md">
              <h2 className="h2" style={{ margin: 0 }}>
                Pronto a iniziare?
              </h2>
              <p className="lead" style={{ margin: 0 }}>
                Esplora locali ed eventi, oppure accedi per gestire i tuoi ordini.
              </p>
              <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", marginTop: 24 }}>
                <Link href="/app" className="btn btn-primary" style={{ minHeight: "52px", padding: "0 32px" }}>
                  Vai all&apos;app
                </Link>
                <Link href={getClientLoginUrl()} className="btn" style={{ minHeight: "52px", padding: "0 32px" }}>
                  Accedi
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="site-footer">
        <div className="container" style={{ padding: "48px 16px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 32 }}>
          <div className="stack-sm">
            <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>Tavò</h3>
            <p className="small" style={{ margin: 0, maxWidth: 280 }}>
              La piattaforma completa per gestire discoteche, eventi e biglietteria.
            </p>
          </div>
          <div className="stack-sm">
            <h4 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Link utili</h4>
            <div className="stack-xs">
              <Link href="/hub" className="small" style={{ display: "block" }}>
                Home
              </Link>
              <Link href="/venues" className="small" style={{ display: "block" }}>
                Per Locali
              </Link>
              <Link href="/app" className="small" style={{ display: "block" }}>
                Area clienti
              </Link>
            </div>
          </div>
          <div className="stack-sm">
            <h4 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Supporto</h4>
            <div className="stack-xs">
              <a href="mailto:support@tavo.it" className="small" style={{ display: "block" }}>
                support@tavo.it
              </a>
            </div>
          </div>
          <div style={{ width: "100%", textAlign: "center", marginTop: 32, paddingTop: 32, borderTop: "1px solid var(--line)" }}>
            <p className="small" style={{ margin: 0, opacity: 0.7 }}>
              © {new Date().getFullYear()} Tavò — Gestione locale e biglietteria
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}

/* ---------- COMPONENTI ---------- */

function FeatureCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="glass" style={{ padding: 28 }}>
      <h3 style={{ fontWeight: 700, margin: "0 0 12px 0", fontSize: "20px" }}>{title}</h3>
      <p className="lead" style={{ fontSize: "15px", lineHeight: 1.6, margin: 0 }}>{text}</p>
    </div>
  );
}

function StepCard({ step, title, text }: { step: string; title: string; text: string }) {
  return (
    <div className="glass" style={{ padding: 28 }}>
      <div className="stack-sm">
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 48,
            height: 48,
            borderRadius: "50%",
            backgroundColor: "var(--accent)",
            color: "var(--bg)",
            fontWeight: 700,
            fontSize: "20px",
            marginBottom: 12,
          }}
        >
          {step}
        </div>
        <h3 style={{ fontWeight: 700, margin: "0 0 8px 0", fontSize: "20px" }}>{title}</h3>
        <p className="lead" style={{ fontSize: "15px", lineHeight: 1.6, margin: 0 }}>{text}</p>
      </div>
    </div>
  );
}
