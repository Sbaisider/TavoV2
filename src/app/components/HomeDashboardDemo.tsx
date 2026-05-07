"use client";

import { useState, useMemo } from "react";
import styles from "../home.module.css";

type Stato = "libero" | "attesa" | "aperto" | "servito";
type Tab = "eventi" | "tavoli" | "ordini";

const STATI: Record<
  Stato,
  { label: string; pill: string; next: Stato }
> = {
  libero: { label: "Libero", pill: "neutral", next: "attesa" },
  attesa: { label: "In attesa", pill: "warning", next: "aperto" },
  aperto: { label: "Ordine aperto", pill: "accent", next: "servito" },
  servito: { label: "Servito", pill: "success", next: "libero" },
};

type TavoloRow = {
  id: string;
  sala: string;
  cliente: string;
  stato: Stato;
  coperti: number;
};

const initialTavoli: TavoloRow[] = [
  { id: "T-04", sala: "Sala 1", cliente: "Bianchi", stato: "servito", coperti: 4 },
  { id: "T-07", sala: "Sala 1", cliente: "Rossi", stato: "attesa", coperti: 2 },
  { id: "T-11", sala: "Dehors", cliente: "Verdi · 5°", stato: "aperto", coperti: 6 },
  { id: "T-14", sala: "Sala 2", cliente: "—", stato: "libero", coperti: 0 },
  { id: "T-18", sala: "Sala 2", cliente: "Conte", stato: "aperto", coperti: 3 },
];

type OrdineRow = {
  id: string;
  tavolo: string;
  articoli: string;
  totale: number;
  stato: "in-corso" | "consegnato";
};

const initialOrdini: OrdineRow[] = [
  { id: "#A21", tavolo: "T-11", articoli: "Bottiglia + 4 mixer", totale: 180, stato: "in-corso" },
  { id: "#A20", tavolo: "T-04", articoli: "2 long drink", totale: 24, stato: "consegnato" },
  { id: "#A19", tavolo: "T-18", articoli: "Spritz round", totale: 36, stato: "in-corso" },
];

export function HomeDashboardDemo() {
  const [tab, setTab] = useState<Tab>("tavoli");
  const [tavoli, setTavoli] = useState(initialTavoli);
  const [ordini, setOrdini] = useState(initialOrdini);
  const [serataAperta, setSerataAperta] = useState(true);

  const kpi = useMemo(() => {
    const aperti = tavoli.filter((t) => t.stato === "aperto").length;
    const occupati = tavoli.filter((t) => t.stato !== "libero").length;
    const coperti = tavoli.reduce((acc, t) => acc + (t.stato !== "libero" ? t.coperti : 0), 0);
    const incasso = ordini
      .filter((o) => o.stato !== "consegnato" || true)
      .reduce((acc, o) => acc + o.totale, 0);
    return { aperti, occupati, coperti, incasso };
  }, [tavoli, ordini]);

  const ciclaStato = (id: string) => {
    setTavoli((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              stato: STATI[t.stato].next,
              cliente: t.stato === "servito" ? "—" : t.cliente === "—" ? "Nuovo" : t.cliente,
              coperti: t.stato === "servito" ? 0 : t.coperti === 0 ? 2 : t.coperti,
            }
          : t,
      ),
    );
  };

  const consegnaOrdine = (id: string) => {
    setOrdini((prev) =>
      prev.map((o) => (o.id === id ? { ...o, stato: "consegnato" as const } : o)),
    );
  };

  const aggiungiOrdine = () => {
    const num = ordini.length + 22;
    const nuovo: OrdineRow = {
      id: `#A${num}`,
      tavolo: "T-07",
      articoli: "Round nuovo",
      totale: 48,
      stato: "in-corso",
    };
    setOrdini((prev) => [nuovo, ...prev]);
  };

  return (
    <div className={styles.demoWrap}>
      <div className={styles.demoWindow} role="region" aria-label="Anteprima interattiva di Tavò">
        {/* Titlebar browser-style */}
        <div className={styles.demoTitlebar}>
          <span className={styles.demoDots} aria-hidden>
            <span /> <span /> <span />
          </span>
          <div className={styles.demoUrlBar}>
            <span className={styles.demoUrlLock} aria-hidden>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 018 0v4" />
              </svg>
            </span>
            tavò.app/club/sirio/serate/sabato-16-05
          </div>
          <span className={styles.demoLiveBadge}>
            <span className={styles.demoLiveDot} aria-hidden /> Demo
          </span>
        </div>

        {/* Body: sidebar + main */}
        <div className={styles.demoBody}>
          <aside className={styles.demoSidebar} aria-label="Demo nav">
            <div className={styles.demoSidebarBrand}>
              <svg width="14" height="12" viewBox="0 0 2096 1900" xmlns="http://www.w3.org/2000/svg">
                <path fill="#f5b921" d="M0 0 L2096 0 L2096 380 L1812 380 L1812 658 L1382 658 L1382 1880 L714 1880 L714 658 L284 658 L284 380 L0 380 Z M180 180 L180 480 L380 480 L380 758 L810 758 L810 1780 L1286 1780 L1286 758 L1716 758 L1716 480 L1916 480 L1916 180 Z" />
              </svg>
              <span>Caffè Sirio</span>
            </div>

            <div className={styles.demoSidebarLabel}>Operativo</div>

            <button
              type="button"
              className={`${styles.demoSidebarItem} ${tab === "eventi" ? styles.demoSidebarItemActive : ""}`}
              onClick={() => setTab("eventi")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18"/></svg>
              Eventi
            </button>

            <button
              type="button"
              className={`${styles.demoSidebarItem} ${tab === "tavoli" ? styles.demoSidebarItemActive : ""}`}
              onClick={() => setTab("tavoli")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 10h18"/><path d="M5 10v8M19 10v8"/><path d="M3 6h18l-1 4H4z"/></svg>
              Tavoli
              <span className={styles.demoSidebarBadge}>{kpi.occupati}</span>
            </button>

            <button
              type="button"
              className={`${styles.demoSidebarItem} ${tab === "ordini" ? styles.demoSidebarItemActive : ""}`}
              onClick={() => setTab("ordini")}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6"/><path d="M9 17h4"/></svg>
              Ordini
            </button>

            <div className={styles.demoSidebarSpacer} />

            <div className={styles.demoSidebarLabel}>Sistema</div>
            <div className={`${styles.demoSidebarItem} ${styles.demoSidebarItemDisabled}`}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 7l9-4 9 4v13H3z"/></svg>
              Magazzino
              <span className={styles.demoSidebarSoon}>presto</span>
            </div>
            <div className={`${styles.demoSidebarItem} ${styles.demoSidebarItemDisabled}`}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 20V11"/><path d="M9 20V4"/><path d="M15 20v-6"/><path d="M21 20V8"/></svg>
              Analytics
              <span className={styles.demoSidebarSoon}>presto</span>
            </div>
          </aside>

          <main className={styles.demoMain}>
            {/* Topbar: breadcrumb + apri/chiudi serata */}
            <div className={styles.demoTopbar}>
              <div className={styles.demoBreadcrumb}>
                <span style={{ color: "var(--subtle)" }}>{tab === "eventi" ? "Eventi" : tab === "tavoli" ? "Tavoli" : "Ordini"}</span>
                <span style={{ color: "var(--subtle)" }}>/</span>
                <span>Sabato 16/05</span>
              </div>
              <div className={styles.demoTopbarActions}>
                {serataAperta ? (
                  <span className={`${styles.demoStatusChip} ${styles.demoStatusChipOpen}`}>
                    <span className={styles.demoLiveDot} aria-hidden /> Live
                  </span>
                ) : (
                  <span className={styles.demoStatusChip}>
                    Chiusa
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSerataAperta((s) => !s)}
                  className={styles.demoTopbarBtn}
                >
                  {serataAperta ? "Chiudi serata" : "Apri serata"}
                </button>
              </div>
            </div>

            {/* KPI strip */}
            <div className={styles.demoKpis}>
              <div className={styles.demoKpi}>
                <div className={styles.demoKpiLabel}>Tavoli aperti</div>
                <div className={styles.demoKpiValue}>{kpi.aperti}<span className={styles.demoKpiUnit}>/{tavoli.length}</span></div>
              </div>
              <div className={styles.demoKpi}>
                <div className={styles.demoKpiLabel}>Occupati</div>
                <div className={styles.demoKpiValue}>{kpi.occupati}</div>
              </div>
              <div className={styles.demoKpi}>
                <div className={styles.demoKpiLabel}>Pax</div>
                <div className={styles.demoKpiValue}>{kpi.coperti}</div>
              </div>
              <div className={styles.demoKpi}>
                <div className={styles.demoKpiLabel}>Incasso live</div>
                <div className={styles.demoKpiValue}>€{kpi.incasso}</div>
              </div>
            </div>

            {/* Tab content */}
            {tab === "tavoli" && (
              <div className={styles.demoTable}>
                <div className={styles.demoTableHead}>
                  <div>Tav.</div>
                  <div>Sala</div>
                  <div>Cliente</div>
                  <div>Stato</div>
                  <div style={{ textAlign: "right" }}>Pax</div>
                </div>
                {tavoli.map((t) => {
                  const s = STATI[t.stato];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => ciclaStato(t.id)}
                      className={styles.demoTableRow}
                      title="Click per cambiare stato"
                    >
                      <div className={styles.demoTableCellId}>{t.id}</div>
                      <div className={styles.demoTableCellMuted}>{t.sala}</div>
                      <div>{t.cliente}</div>
                      <div>
                        <span className={`pill pill-${s.pill}`}>{s.label}</span>
                      </div>
                      <div className={styles.demoTableCellMuted} style={{ textAlign: "right" }}>
                        {t.coperti || "—"}
                      </div>
                    </button>
                  );
                })}
                <div className={styles.demoTableHint}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2 2"/></svg>
                  Click su un tavolo per ciclarne lo stato. Tutto fittizio.
                </div>
              </div>
            )}

            {tab === "eventi" && (
              <div className={styles.demoTable}>
                <div className={styles.demoTableHead} style={{ gridTemplateColumns: "1fr 100px 100px 110px 90px" }}>
                  <div>Serata</div>
                  <div>Format</div>
                  <div>Sede</div>
                  <div>Stato</div>
                  <div style={{ textAlign: "right" }}>Pax</div>
                </div>
                <div className={styles.demoTableRowStatic} style={{ gridTemplateColumns: "1fr 100px 100px 110px 90px" }}>
                  <div className={styles.demoTableCellId}>Sabato 16/05</div>
                  <div className={styles.demoTableCellMuted}>Hip-hop</div>
                  <div className={styles.demoTableCellMuted}>Sirio</div>
                  <div><span className="pill pill-success"><span className={styles.demoLiveDot} aria-hidden style={{background:"var(--success)"}}/>Aperta</span></div>
                  <div className={styles.demoTableCellMuted} style={{ textAlign: "right" }}>{kpi.coperti}</div>
                </div>
                <div className={styles.demoTableRowStatic} style={{ gridTemplateColumns: "1fr 100px 100px 110px 90px" }}>
                  <div className={styles.demoTableCellId}>Domenica 17/05</div>
                  <div className={styles.demoTableCellMuted}>Reggaeton</div>
                  <div className={styles.demoTableCellMuted}>Sirio</div>
                  <div><span className="pill pill-info">Schedulata</span></div>
                  <div className={styles.demoTableCellMuted} style={{ textAlign: "right" }}>—</div>
                </div>
                <div className={styles.demoTableRowStatic} style={{ gridTemplateColumns: "1fr 100px 100px 110px 90px" }}>
                  <div className={styles.demoTableCellId}>Sabato 09/05</div>
                  <div className={styles.demoTableCellMuted}>Latino</div>
                  <div className={styles.demoTableCellMuted}>Sirio</div>
                  <div><span className="pill pill-neutral">Chiusa</span></div>
                  <div className={styles.demoTableCellMuted} style={{ textAlign: "right" }}>52</div>
                </div>
                <div className={styles.demoTableHint}>
                  Lifecycle <code style={{color:"var(--text)"}}>scheduled → open → closed</code>. Un solo evento aperto per locale.
                </div>
              </div>
            )}

            {tab === "ordini" && (
              <div className={styles.demoTable}>
                <div className={styles.demoCambusaHead}>
                  <span>Ordini serata · {ordini.length}</span>
                  <button type="button" className={styles.demoTopbarBtn} onClick={aggiungiOrdine}>
                    + Nuovo ordine
                  </button>
                </div>
                <div className={styles.demoOrdiniScroll}>
                  <div className={styles.demoTableHead} style={{ gridTemplateColumns: "70px 70px 1fr 90px 130px", position: "sticky", top: 0, background: "var(--surface, #161310)", zIndex: 1 }}>
                    <div>Ordine</div>
                    <div>Tav.</div>
                    <div>Articoli</div>
                    <div style={{ textAlign: "right" }}>Tot.</div>
                    <div style={{ textAlign: "right" }}>Stato</div>
                  </div>
                  {ordini.map((o) => (
                    <div key={o.id} className={styles.demoTableRowStatic} style={{ gridTemplateColumns: "70px 70px 1fr 90px 130px" }}>
                      <div className={styles.demoTableCellId}>{o.id}</div>
                      <div className={styles.demoTableCellMuted}>{o.tavolo}</div>
                      <div>{o.articoli}</div>
                      <div className={styles.demoTableCellMuted} style={{ textAlign: "right" }}>€{o.totale}</div>
                      <div style={{ textAlign: "right", display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center" }}>
                        {o.stato === "consegnato" ? (
                          <span className="pill pill-success">Consegnato</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => consegnaOrdine(o.id)}
                            className={`pill pill-warning ${styles.demoPillButton}`}
                            title="Click per segnare come consegnato"
                          >
                            Non consegnato
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className={styles.demoTableHint}>
                  Aggiungi ordini, segnali consegnati. Tutto fittizio: niente è salvato.
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      <p className={styles.demoCaption}>
        Anteprima interattiva. Niente account, niente dati salvati — clicca, prova, vedi come gira Tavò.
      </p>
    </div>
  );
}
