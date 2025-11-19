"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect } from "react";
import MarqueeGallery from "@/components/MarqueeGallery";

export default function LandingDarkDisco() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach(e => e.isIntersecting && e.target.classList.add("in")),
      { threshold: 0.08 }
    );
    document.querySelectorAll<HTMLElement>(".reveal").forEach(el => io.observe(el));

    const details = document.querySelector<HTMLDetailsElement>("details.nav-mobile");
    if (!details) return;
    const close = () => { details.open = false; };
    details.querySelectorAll("a, button, .overlay").forEach(n => n.addEventListener("click", close));
    return () => details.querySelectorAll("a, button, .overlay").forEach(n => n.removeEventListener("click", close));
  }, []);

  return (
    <main>
      {/* Sfondo rifrazioni, fisso dietro tutto */}
      <div className="disco-bg" aria-hidden>
        <div className="layer" />
        <div className="flare" />
      </div>

      {/* HEADER scuro in vetro */}
      <header className="site-header">
        <div className="container navbar">
          {/* Centro */}
          <div className="nav-center">
            <a href="#funzioni" className="nav-link">Funzioni</a>
            <a href="#tecnologia" className="nav-link">Tecnologia</a>
            <a href="#contatti" className="nav-link">Contatti</a>
          </div>

          {/* Destra */}
          <div className="nav-right">
            <Link href="/console/login" className="nav-btn">Accedi</Link>
            <Link href="/tenants/register" className="nav-btn">Registrati</Link>
 
          </div>

          {/* Mobile */}
          <details className="nav-mobile">
            <summary aria-label="Apri menu">
              <span className="burger"><i/><i/><i/></span>
            </summary>
            <div className="overlay" aria-hidden />
            <div className="drawer card">
              <a href="#funzioni">Funzioni</a>
              <a href="#tecnologia">Tecnologia</a>
              <Link href="/console/login" className="btn btn-primary" style={{justifyContent:"center"}}>Accedi</Link>
              <Link href="/console/register" className="btn btn-primary" style={{justifyContent:"center"}}>Registrati</Link>
            </div>
          </details>
        </div>
      </header>




      {/* HERO */}
      <section className="hero">
        <div className="container">
          <div className="stack-lg" style={{ textAlign: "center", maxWidth: 980, margin: "0 auto" }}>
            <Image src="/tavo-logo.png" alt="" width={100} height={100} className="hero-logo" />
            <p className="small" style={{ letterSpacing: ".18em", textTransform: "uppercase" }}>gestionale per club</p>
            <h1 className="h1">Tavò</h1>
            <p className="lead">
              Tavoli, ordini, magazzino, cambusa, incassi e ruoli in un’unica console
            </p>
          </div>
        </div>
      </section>

      {/* FEATURE GRID */}
      <section id="funzioni" className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center" }}>Funzioni</h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <Feature title="Mappa Privè" text="Mappa personalizzata, prenotazioni, tavoli, e tanto altro" />
            <Feature title="Cassa" text="Gestione liste e pagamenti" />
            <Feature title="Magazzino e Cambusa" text="Scarichi ai bar, ordini dei tavoli, bolle con foto, scorte sempre sottocchio" />
          </div>
        </div>
      </section>

      

    <MarqueeGallery />
      


      {/* TECNOLOGIA */}
      <section id="tecnologia" className="section">
        <div className="container reveal">
          <h2 className="h2" style={{ textAlign: "center" }}>Tecnologia & Sicurezza</h2>
          <div className="grid grid-3" style={{ marginTop: 28 }}>
            <TechCard title="Affidabilità" text="Postgres, migrazioni versionate, backup automatici." />
            <TechCard title="Accessi" text="Sessioni isolate, cookie httpOnly, JWT con rotazione." />
            <TechCard title="Ruoli" text="Admin, Staff, Cambusa, Tavoli" />
          </div>
        </div>
      </section>

      {/* CONTATTI: email secca */}
      <section id="contatti" className="section">
        <div className="container reveal">
          <div className="glass" style={{ padding: 28, textAlign: "center", maxWidth: 760, margin: "0 auto" }}>
            <div className="stack">
              <h2 className="h2">Rivoluziona la gestione della tua discoteca</h2>
              <a className="btn btn-primary"  href="/tenants/register">REGISTRATI QUI!</a>

            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="site-footer">
        <div className="container" style={{ display: "flex", justifyContent: "right", gap: 16, flexWrap: "wrap" }}>
          <div style={{ color: "var(--muted)" }}>© {new Date().getFullYear()} Tavò — gestionale per club</div>
        </div>
      </footer>
    </main>
  );
}

/* ---------- COMPONENTI ---------- */

function Feature({ title, text }: { title: string; text: string }) {
  return (
    <div className="glass" style={{ padding: 28 }}>
      <h3 style={{ fontWeight: 700, margin: "0 0 8px 0" }}>{title}</h3>
      <p className="lead" style={{ fontSize: "15px", lineHeight: 1.6 }}>{text}</p>
    </div>
  );
}

function TechCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="glass" style={{ padding: 28 }}>
      <h3 style={{ fontWeight: 700, margin: "0 0 8px 0" }}>{title}</h3>
      <p className="lead" style={{ fontSize: "15px", lineHeight: 1.6 }}>{text}</p>
    </div>
  );
}

function Shot({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="glass" style={{ position: "relative", aspectRatio: "16/9", overflow: "hidden" }}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 900px) 100vw, 33vw"
        style={{ objectFit: "cover" }}
        priority={false}
      />
    </div>
  );
}

function Faq({ q, a }: { q: string; a: string }) {
  return (
    <details className="glass faq" style={{ padding: 20 }}>
      <summary style={{ fontWeight: 600, cursor: "pointer" }}>{q}</summary>
      <p style={{ marginTop: 8 }}>{a}</p>
    </details>
  );
}
