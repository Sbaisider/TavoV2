// src/app/venues/page.tsx
/*
Pagina dedicata per locali: value prop, feature, onboarding, FAQ
TEST MANUALE:
1. Apri /venues: vedi hero, feature, step, FAQ
2. Click "Accedi alla console" -> /console/login
3. Click "Richiedi accesso" -> /console/login?mode=signup
*/
"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function VenuesPage() {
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
            <Link href="/venues" className="nav-link" style={{ color: "var(--accent)" }}>
              Per Locali
            </Link>
            <Link href="/clients" className="nav-link">
              Per Clienti
            </Link>
            <Link href="/venues#faq" className="nav-link">
              FAQ
            </Link>
          </nav>

          <div className="nav-right">
            <Link href="/console/login" className="nav-btn">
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
              <Link href="/venues#faq">FAQ</Link>
              <hr style={{ borderColor: "var(--line)", margin: "12px 0" }} />
              <Link href="/console/login" className="btn btn-primary" style={{ justifyContent: "center" }}>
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
            <h1 className="h1">Gestisci il tuo locale con Tavò</h1>
            <p className="lead" style={{ maxWidth: 720, margin: "0 auto" }}>
              La piattaforma completa per organizzare eventi, vendere biglietti, gestire liste PR, check-in e cassa operativa. Tutto in un'unica console professionale.
            </p>
            <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", marginTop: 32 }}>
              <Link href="/console/login" className="btn btn-primary" style={{ minHeight: "52px", padding: "0 32px" }}>
                Accedi alla console
              </Link>
              <Link href="/console/request-access" className="btn" style={{ minHeight: "52px", padding: "0 32px" }}>
                Richiedi accesso
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* VALUE PROP */}
      <section className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Perché scegliere Tavò
          </h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <FeatureCard
              title="Gestione completa"
              text="Organizza eventi, gestisci prenotazioni, controlla tavoli e magazzino. Tutto dalla stessa console."
            />
            <FeatureCard
              title="Biglietteria integrata"
              text="Vendi biglietti online con Stripe, gestisci tipologie, prezzi e disponibilità in tempo reale."
            />
            <FeatureCard
              title="Liste PR e inviti"
              text="Organizza liste invito, gestisci accessi VIP e prenotazioni. Controllo totale sugli ospiti."
            />
            <FeatureCard
              title="Check-in rapido"
              text="Verifica biglietti e accessi in tempo reale con scanner veloce. Gestisci ingressi senza attese."
            />
            <FeatureCard
              title="Cassa operativa"
              text="Gestisci pagamenti, ordini e report in tempo reale. Tutto sincronizzato e tracciato."
            />
            <FeatureCard
              title="Report e analisi"
              text="Analizza vendite, incassi, presenze e performance degli eventi. Dati sempre aggiornati."
            />
          </div>
        </div>
      </section>

      {/* COME FUNZIONA - ONBOARDING */}
      <section className="section" style={{ backgroundColor: "var(--bg-elev)" }}>
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Come iniziare
          </h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <StepCard
              step="1"
              title="Richiedi accesso"
              text="Compila il form di registrazione con i dati del tuo locale. Il team Tavò valuterà la richiesta e ti contatterà per l'approvazione."
            />
            <StepCard
              step="2"
              title="Configura il tuo locale"
              text="Dopo l'approvazione, completa il profilo del locale, aggiungi eventi, imposta tipologie di biglietti e prezzi."
            />
            <StepCard
              step="3"
              title="Inizia a gestire"
              text="Vendi biglietti, gestisci accessi, controlla incassi e analizza i report. Tutto dalla tua console."
            />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center", marginBottom: 40 }}>
            Domande frequenti
          </h2>
          <div className="stack-md" style={{ maxWidth: 800, margin: "0 auto" }}>
            <FAQItem
              question="Come posso registrare il mio locale?"
              answer="Clicca su 'Richiedi accesso' e compila il form con i dati del tuo locale. Il team Tavò valuterà la richiesta e ti contatterà per l'approvazione. Una volta approvato, potrai accedere alla console e iniziare a configurare il tuo locale."
            />
            <FAQItem
              question="Quanto costa usare Tavò?"
              answer="Tavò offre piani flessibili in base alle tue esigenze. Contattaci per maggiori informazioni sui prezzi e le funzionalità disponibili per il tuo locale."
            />
            <FAQItem
              question="Come funziona la vendita di biglietti?"
              answer="I pagamenti vengono gestiti tramite Stripe, garantendo sicurezza e facilità d'uso. Puoi configurare tipologie di biglietti, prezzi e disponibilità. I clienti acquistano direttamente online e tu gestisci tutto dalla console."
            />
            <FAQItem
              question="Posso gestire più locali con un solo account?"
              answer="Sì, puoi gestire più locali con un unico account. Ogni locale ha il suo profilo, eventi e configurazioni separate."
            />
            <FAQItem
              question="Come funziona il check-in?"
              answer="Il sistema di check-in ti permette di verificare biglietti e accessi in tempo reale. Puoi usare lo scanner integrato o verificare manualmente. Tutti gli accessi vengono tracciati e sincronizzati."
            />
            <FAQItem
              question="Posso integrare Tavò con altri sistemi?"
              answer="Tavò offre API e integrazioni per collegare la piattaforma con altri sistemi del tuo locale. Contattaci per maggiori informazioni sulle integrazioni disponibili."
            />
          </div>
        </div>
      </section>

      {/* CTA FINALE */}
      <section className="section" style={{ backgroundColor: "var(--bg-elev)" }}>
        <div className="container reveal">
          <div className="glass" style={{ padding: 48, textAlign: "center", maxWidth: 760, margin: "0 auto" }}>
            <div className="stack-md">
              <h2 className="h2" style={{ margin: 0 }}>
                Pronto a iniziare?
              </h2>
              <p className="lead" style={{ margin: 0 }}>
                Accedi alla console o richiedi l'accesso per il tuo locale.
              </p>
              <div style={{ display: "flex", gap: 16, justifyContent: "center", flexWrap: "wrap", marginTop: 24 }}>
                <Link href="/console/login" className="btn btn-primary" style={{ minHeight: "52px", padding: "0 32px" }}>
                  Accedi alla console
                </Link>
                <Link href="/console/request-access" className="btn" style={{ minHeight: "52px", padding: "0 32px" }}>
                  Richiedi accesso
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
              <Link href="/clients" className="small" style={{ display: "block" }}>
                Per Clienti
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
