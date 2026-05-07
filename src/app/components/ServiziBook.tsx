"use client";

import { useEffect, useState } from "react";
import {
  IconTables,
  IconReceipt,
  IconPR,
  IconFloorplan,
  IconWarehouse,
  IconCambusa,
  IconRoles,
  IconCalendar,
  IconLocations,
  IconLayoutRequest,
  IconAnalytics,
  IconSettings,
} from "../app/club/NavIcons";
import styles from "../home.module.css";

type StatoServ = "live" | "premium" | "roadmap";
type Svc = { Icon: typeof IconTables; titolo: string; desc: string; stato?: StatoServ };
type Gruppo = { titolo: string; servizi: Svc[] };

const PAGES: Gruppo[] = [
  {
    titolo: "Operativo serata",
    servizi: [
      { Icon: IconTables, titolo: "Tavoli in tempo reale", desc: "Stato di ogni tavolo aggiornato in diretta per cassa, staff e PR." },
      { Icon: IconReceipt, titolo: "Ordini in tempo reale", desc: "Ogni ordine registrato subito, visibile a cassa e cambusa." },
      { Icon: IconCambusa, titolo: "Cambusa & storico", desc: "Archivio completo degli ordini per riconciliare il giorno dopo." },
      { Icon: IconCalendar, titolo: "Lifecycle eventi", desc: "Una sola serata aperta per locale, stati controllati." },
    ],
  },
  {
    titolo: "Struttura del locale",
    servizi: [
      { Icon: IconLocations, titolo: "Sedi multiple", desc: "Più sedi sotto lo stesso club; catalogo e piantina indipendenti." },
      { Icon: IconFloorplan, titolo: "Piantina personalizzata", desc: "Disegnata sul tuo locale: zone, bancone, dancefloor.", stato: "premium" },
      { Icon: IconLayoutRequest, titolo: "Richiesta piantina", desc: "Inoltra al team la richiesta di disegno della piantina." },
      { Icon: IconCalendar, titolo: "Format & serate", desc: "Ricorrenze tematiche, visibilità pubblica o privata." },
    ],
  },
  {
    titolo: "Liste & PR",
    servizi: [
      { Icon: IconPR, titolo: "Liste PR per evento", desc: "Una lista per serata, conferma diretta dello staff." },
      { Icon: IconPR, titolo: "Campo PR sulla prenotazione", desc: "Sai chi ha portato chi: il PR è legato alla riga live." },
      { Icon: IconReceipt, titolo: "Tavoli extra", desc: "Crei un tavolo dentro la serata senza toccare il catalogo." },
    ],
  },
  {
    titolo: "Magazzino & Bar",
    servizi: [
      { Icon: IconWarehouse, titolo: "Magazzino post-serata", desc: "Riconciliazione consumi e carichi merci a fine serata.", stato: "roadmap" },
      { Icon: IconReceipt, titolo: "Importa prodotti da bolla (OCR)", desc: "Carichi una foto della bolla o della fattura: l'OCR estrae prodotti e quantità, tu confermi prima dell'import in magazzino.", stato: "roadmap" },
      { Icon: IconCambusa, titolo: "Gestione bar & scorte", desc: "Bar di default rinominabile, scorte separate dagli ordini.", stato: "roadmap" },
    ],
  },
  {
    titolo: "Sicurezza & ruoli",
    servizi: [
      { Icon: IconRoles, titolo: "Ruoli granulari", desc: "Owner, manager, staff, PR. Ognuno vede solo il suo." },
      { Icon: IconSettings, titolo: "2FA TOTP", desc: "Autenticazione a due fattori opzionale via authenticator." },
      { Icon: IconRoles, titolo: "Multi-tenant isolato", desc: "Ogni club è un'organizzazione separata. Zero leak." },
      { Icon: IconAnalytics, titolo: "Audit log", desc: "Tracciamento delle azioni sensibili: chi, cosa, quando." },
    ],
  },
  {
    titolo: "Analisi",
    servizi: [
      { Icon: IconAnalytics, titolo: "Analytics & KPI", desc: "Trend coperti, scontrino medio, tasso conferma in lista.", stato: "roadmap" },
    ],
  },
];

const STATO_LABEL: Record<StatoServ, string> = {
  live: "Live",
  premium: "Premium",
  roadmap: "Presto",
};
const STATO_PILL: Record<StatoServ, string> = {
  live: "pill-success",
  premium: "pill-accent",
  roadmap: "pill-neutral",
};

export function ServiziBook() {
  const [page, setPage] = useState(0);
  const total = PAGES.length;

  const go = (next: number) => {
    if (next < 0 || next >= total) return;
    setPage(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target && (e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === "ArrowRight") setPage((p) => Math.min(total - 1, p + 1));
      if (e.key === "ArrowLeft") setPage((p) => Math.max(0, p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  return (
    <div className={styles.book}>
      <div className={styles.bookViewport}>
        <div
          className={styles.bookSlider}
          style={{
            width: `${total * 100}%`,
            transform: `translateX(-${page * (100 / total)}%)`,
          }}
        >
          {PAGES.map((g, i) => (
            <article
              key={g.titolo}
              className={styles.bookPage}
              style={{ width: `${100 / total}%` }}
              aria-hidden={i !== page}
            >
              <header className={styles.bookPageHead}>
                <span className={styles.bookPageEyebrow}>
                  {String(i + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
                </span>
                <h2 className={styles.bookPageTitle}>{g.titolo}</h2>
              </header>
              <div className={styles.bookGrid} data-count={g.servizi.length}>
                {g.servizi.map((s) => (
                  <div key={s.titolo} className={styles.bookCard}>
                    <div className={styles.bookCardHead}>
                      <span className={styles.servCardIcon} aria-hidden>
                        <s.Icon size={16} />
                      </span>
                      {s.stato ? (
                        <span className={`pill ${STATO_PILL[s.stato]}`}>{STATO_LABEL[s.stato]}</span>
                      ) : null}
                    </div>
                    <h3 className={styles.bookCardTitle}>{s.titolo}</h3>
                    <p className={styles.bookCardDesc}>{s.desc}</p>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>

      <nav className={styles.bookNav} aria-label="Sfoglia servizi">
        <button
          type="button"
          className={styles.bookNavBtn}
          onClick={() => go(page - 1)}
          disabled={page === 0}
          aria-label="Pagina precedente"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
          <span>Indietro</span>
        </button>

        <div className={styles.bookNavCenter}>
          <span className={styles.bookNavLabel}>{PAGES[page]?.titolo}</span>
          <div className={styles.bookDots} role="tablist">
            {PAGES.map((g, i) => (
              <button
                key={g.titolo}
                type="button"
                role="tab"
                aria-selected={i === page}
                aria-label={`Vai a pagina ${i + 1}: ${g.titolo}`}
                onClick={() => go(i)}
                className={`${styles.bookDot} ${i === page ? styles.bookDotActive : ""}`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          className={styles.bookNavBtn}
          onClick={() => go(page + 1)}
          disabled={page === total - 1}
          aria-label="Pagina successiva"
        >
          <span>Avanti</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg>
        </button>
      </nav>
    </div>
  );
}
