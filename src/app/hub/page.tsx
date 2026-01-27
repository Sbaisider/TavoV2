// src/app/hub/page.tsx
/*
Entry point universale di Tavò: landing + navigazione + accessi
TEST MANUALE:
1. Apri /hub: vedi hero, sezioni, navbar completa
2. Click "Accedi" → dropdown con opzioni
3. Click "Entra come Cliente" → /app o /app/login o /console/login?mode=consumer
4. Click "Gestisci il tuo locale" → /console/login
5. Scroll: header sticky, sezioni animate
*/
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function HubPage() {
  const [showLoginDropdown, setShowLoginDropdown] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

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

    // Check login status
    checkUserState();

    return () => {
      if (details) {
        details.querySelectorAll("a, button, .overlay").forEach((n) => {
          n.removeEventListener("click", close);
        });
      }
    };
  }, []);

  async function checkUserState() {
    try {
      const meRes = await fetch("/api/me", { cache: "no-store" });
      const meJson = await meRes.json();
      setIsLoggedIn(meRes.ok && meJson?.ok);
    } catch {
      setIsLoggedIn(false);
    }
  }

  // Determina URL login cliente (fallback chain)
  const getClientLoginUrl = () => {
    // Prova /app/login, altrimenti /console/login?mode=consumer
    return "/app/login"; // Se non esiste, il browser mostrerà 404 e possiamo cambiare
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
            <a href="#scopri" className="nav-link">
              Scopri
            </a>
            <Link href="/venues" className="nav-link">
              Per Locali
            </Link>
            <Link href="/clients" className="nav-link">
              Per Clienti
            </Link>
            <a href="#prezzi" className="nav-link">
              Prezzi
            </a>
            <a href="#supporto" className="nav-link">
              Supporto
            </a>
          </nav>

          <div className="nav-right">
            {/* Dropdown Accedi */}
            <div style={{ position: "relative" }}>
              <button
                className="nav-btn"
                onClick={() => setShowLoginDropdown(!showLoginDropdown)}
                onBlur={(e) => {
                  // Close on blur (con delay per permettere click su link)
                  setTimeout(() => setShowLoginDropdown(false), 200);
                }}
              >
                Accedi
              </button>
              {showLoginDropdown && (
                <div
                  className="glass"
                  style={{
                    position: "absolute",
                    top: "100%",
                    right: 0,
                    marginTop: 8,
                    minWidth: 220,
                    padding: 12,
                    zIndex: 1000,
                  }}
                >
                  <div className="stack-sm">
                    <Link
                      href={getClientLoginUrl()}
                      className="btn"
                      style={{ width: "100%", justifyContent: "flex-start" }}
                    >
                      Cliente
                    </Link>
                    <Link
                      href="/console/login"
                      className="btn"
                      style={{ width: "100%", justifyContent: "flex-start" }}
                    >
                      Locale/Staff
                    </Link>
                  </div>
                </div>
              )}
            </div>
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
              <a href="#scopri">Scopri</a>
              <Link href="/venues">Per Locali</Link>
              <Link href="/clients">Per Clienti</Link>
              <a href="#prezzi">Prezzi</a>
              <a href="#supporto">Supporto</a>
              <hr style={{ borderColor: "var(--line)", margin: "12px 0" }} />
              <Link href={getClientLoginUrl()} className="btn">
                Cliente
              </Link>
              <Link href="/console/login" className="btn">
                Locale/Staff
              </Link>
            </div>
          </details>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="hero">
        <div className="container">
          <div className="stack-lg" style={{ textAlign: "center", maxWidth: 980, margin: "0 auto" }}>
            <h1 className="h1">Tavò: meno caos, più serate</h1>
            <p className="lead" style={{ maxWidth: 720, margin: "0 auto" }}>
              La piattaforma per scoprire eventi e gestire locali. Esplora discoteche e acquista biglietti, oppure gestisci il tuo locale con strumenti professionali.
            </p>
            <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", marginTop: 32 }}>
              <Link href="/app" className="btn btn-primary" style={{ minHeight: "52px", padding: "0 32px" }}>
                Esplora eventi
              </Link>
              <Link href="/console/login" className="btn" style={{ minHeight: "52px", padding: "0 32px" }}>
                Gestisci il tuo locale
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* COS'È TAVÒ */}
      <section id="scopri" className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Cos&apos;è Tavò
          </h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <FeatureCard
              title="Gestione Locale"
              text="Organizza eventi, gestisci prenotazioni, controlla tavoli e magazzino. Tutto dalla stessa console."
            />
            <FeatureCard
              title="Biglietteria Integrata"
              text="Vendi biglietti online con Stripe, gestisci liste PR e controlla gli accessi con check-in rapido."
            />
            <FeatureCard
              title="Cassa Operativa"
              text="Gestisci pagamenti, ordini e report in tempo reale. Tutto sincronizzato e tracciato."
            />
          </div>
        </div>
      </section>

      {/* PER CHI È */}
      <section id="per-clienti" className="section" style={{ backgroundColor: "var(--bg-elev)" }}>
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Per chi è Tavò
          </h2>
          <div className="grid grid-2" style={{ marginTop: 28, gap: 32 }}>
            <Card
              title="Clienti"
              description="Trova la tua discoteca preferita, scopri eventi esclusivi e acquista biglietti in pochi click. Esplora locali, consulta calendari eventi e gestisci i tuoi ordini."
              cta="Scopri di più"
              ctaHref="/clients"
            />
            <Card
              title="Locali e Staff"
              description="Gestisci il tuo locale con strumenti professionali: eventi, biglietteria, liste PR, check-in, magazzino e report. Una console completa per tutto il tuo team."
              cta="Scopri di più"
              ctaHref="/venues"
            />
          </div>
        </div>
      </section>

      {/* ESPLORA LOCALI (Guest browsing) */}
      {!isLoggedIn && (
        <section className="section">
          <div className="container reveal">
            <div className="glass" style={{ padding: 48, textAlign: "center", maxWidth: 760, margin: "0 auto" }}>
              <div className="stack-md">
                <h2 className="h2" style={{ margin: 0 }}>
                  Esplora locali
                </h2>
                <p className="lead" style={{ margin: 0 }}>
                  Scopri discoteche, eventi e acquista biglietti senza registrazione.
                </p>
                <Link href="/app" className="btn btn-primary" style={{ minHeight: "52px", padding: "0 32px" }}>
                  Vai all&apos;area clienti
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* PREZZI */}
      <section id="prezzi" className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Prezzi
          </h2>
          <div className="grid grid-2" style={{ marginTop: 28, gap: 32, maxWidth: 900, margin: "28px auto 0" }}>
            <div className="glass" style={{ padding: 32 }}>
              <div className="stack-md">
                <h3 style={{ fontWeight: 700, margin: 0, fontSize: "24px" }}>Per Clienti</h3>
                <p className="lead" style={{ fontSize: "18px", margin: "8px 0", fontWeight: 600, color: "var(--accent)" }}>
                  Gratis
                </p>
                <p className="lead" style={{ fontSize: "15px", lineHeight: 1.7, margin: 0 }}>
                  Esplora locali, scopri eventi e acquista biglietti senza costi aggiuntivi. 
                  La piattaforma è completamente gratuita per i clienti.
                </p>
              </div>
            </div>
            <div className="glass" style={{ padding: 32 }}>
              <div className="stack-md">
                <h3 style={{ fontWeight: 700, margin: 0, fontSize: "24px" }}>Per Locali</h3>
                <p className="lead" style={{ fontSize: "18px", margin: "8px 0", fontWeight: 600, color: "var(--accent)" }}>
                  Su misura
                </p>
                <p className="lead" style={{ fontSize: "15px", lineHeight: 1.7, margin: 0 }}>
                  Piani flessibili in base alle tue esigenze. Contattaci per maggiori informazioni 
                  sui prezzi e le funzionalità disponibili per il tuo locale.
                </p>
                <Link href="/venues" className="btn btn-primary" style={{ width: "100%", marginTop: 8 }}>
                  Scopri di più →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ GENERALE */}
      <section className="section" style={{ backgroundColor: "var(--bg-elev)" }}>
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Domande frequenti
          </h2>
          <div className="stack-md" style={{ maxWidth: 800, margin: "0 auto" }}>
            <FAQItem
              question="Posso acquistare biglietti senza registrarmi?"
              answer="Sì, puoi esplorare locali ed eventi senza registrazione. Per acquistare biglietti potrebbe essere richiesta la creazione di un account gratuito."
            />
            <FAQItem
              question="Come funziona il pagamento dei biglietti?"
              answer="I pagamenti vengono gestiti tramite Stripe, garantendo sicurezza e facilità d'uso. Accettiamo carte di credito e altri metodi di pagamento standard."
            />
            <FAQItem
              question="Come posso gestire il mio locale con Tavò?"
              answer="Visita la pagina 'Per Locali' per scoprire tutte le funzionalità disponibili e come iniziare. Puoi richiedere l'accesso direttamente dalla pagina dedicata."
            />
            <FAQItem
              question="Tavò è gratuito per i clienti?"
              answer="Sì, l'esplorazione di locali ed eventi è completamente gratuita. L'acquisto di biglietti avviene direttamente tramite la piattaforma con pagamento sicuro."
            />
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer id="supporto" className="site-footer">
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
              <Link href="/clients" className="small" style={{ display: "block" }}>
                Per Clienti
              </Link>
              <Link href="/venues" className="small" style={{ display: "block" }}>
                Per Locali
              </Link>
              <Link href="/app" className="small" style={{ display: "block" }}>
                Area clienti
              </Link>
              <Link href="/console/login" className="small" style={{ display: "block" }}>
                Console staff
              </Link>
            </div>
          </div>
          <div className="stack-sm">
            <h4 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>Supporto</h4>
            <div className="stack-xs">
              <a href="mailto:support@tavo.it" className="small" style={{ display: "block" }}>
                support@tavo.it
              </a>
              <p className="small" style={{ margin: 0, opacity: 0.7 }}>
                (placeholder)
              </p>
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

function Card({
  title,
  description,
  cta,
  ctaHref,
}: {
  title: string;
  description: string;
  cta: string;
  ctaHref: string;
}) {
  return (
    <div className="glass" style={{ padding: 32 }}>
      <div className="stack-md">
        <h3 style={{ fontWeight: 700, margin: 0, fontSize: "24px" }}>{title}</h3>
        <p className="lead" style={{ fontSize: "16px", lineHeight: 1.7, margin: 0 }}>{description}</p>
        <Link href={ctaHref} className="btn btn-primary" style={{ width: "100%", marginTop: 8 }}>
          {cta} →
        </Link>
      </div>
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

function FAQItem({ question, answer }: { question: string; answer: string }) {
  return (
    <div className="glass" style={{ padding: 24 }}>
      <div className="stack-sm">
        <h3 style={{ fontWeight: 700, margin: 0, fontSize: "18px" }}>{question}</h3>
        <p className="lead" style={{ fontSize: "15px", lineHeight: 1.6, margin: 0, opacity: 0.9 }}>{answer}</p>
      </div>
    </div>
  );
}
