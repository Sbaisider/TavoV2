"use client";

import { useState, useRef } from "react";
import styles from "../home.module.css";
import {
  IconTables,
  IconReceipt,
  IconPR,
  IconFloorplan,
  IconWarehouse,
  IconCambusa,
  IconRoles,
} from "../app/club/NavIcons";

type ModuleId = "tavoli" | "ordini" | "pr" | "piantina" | "magazzino" | "bar" | "ruoli";

const MODULES: { id: ModuleId; label: string; Icon: typeof IconTables }[] = [
  { id: "tavoli", label: "Tavoli", Icon: IconTables },
  { id: "piantina", label: "Piantina", Icon: IconFloorplan },
  { id: "ordini", label: "Ordini", Icon: IconReceipt },
  { id: "pr", label: "Liste PR", Icon: IconPR },
  { id: "magazzino", label: "Magazzino", Icon: IconWarehouse },
  { id: "bar", label: "Bar", Icon: IconCambusa },
  { id: "ruoli", label: "Ruoli", Icon: IconRoles },
];

export function ModulesPlayground() {
  const [active, setActive] = useState<ModuleId>("tavoli");

  return (
    <div className={styles.modulesPanel}>
      <div className={styles.modulesPage}>
        {active === "tavoli" && <PageTavoli />}
        {active === "ordini" && <PageOrdini />}
        {active === "pr" && <PagePR />}
        {active === "piantina" && <PagePiantina />}
        {active === "magazzino" && <PageMagazzino />}
        {active === "bar" && <PageBar />}
        {active === "ruoli" && <PageRuoli />}
      </div>
      <div className={styles.modulesTabs} role="tablist">
        {MODULES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={active === m.id}
            onClick={() => setActive(m.id)}
            className={`${styles.modulesTab} ${active === m.id ? styles.modulesTabActive : ""}`}
          >
            <m.Icon size={14} />
            <span>{m.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ============== Page: Tavoli ============== */

type Stato = "libero" | "attesa" | "aperto" | "servito";
const STATI: Record<Stato, { label: string; pill: string; next: Stato }> = {
  libero: { label: "Libero", pill: "neutral", next: "attesa" },
  attesa: { label: "In attesa", pill: "warning", next: "aperto" },
  aperto: { label: "Aperto", pill: "accent", next: "servito" },
  servito: { label: "Servito", pill: "success", next: "libero" },
};

function PageTavoli() {
  const [tavoli, setTavoli] = useState([
    { id: "T-04", sala: "Sala 1", cliente: "Bianchi", stato: "servito" as Stato, coperti: 4 },
    { id: "T-07", sala: "Sala 1", cliente: "Rossi", stato: "attesa" as Stato, coperti: 2 },
    { id: "T-11", sala: "Dehors", cliente: "Verdi", stato: "aperto" as Stato, coperti: 6 },
    { id: "T-14", sala: "Sala 2", cliente: "—", stato: "libero" as Stato, coperti: 0 },
    { id: "T-18", sala: "Sala 2", cliente: "Conte", stato: "aperto" as Stato, coperti: 3 },
  ]);
  const aperti = tavoli.filter((t) => t.stato === "aperto").length;
  const occupati = tavoli.filter((t) => t.stato !== "libero").length;
  const ciclo = (id: string) =>
    setTavoli((p) => p.map((t) => (t.id === id ? { ...t, stato: STATI[t.stato].next } : t)));
  return (
    <div>
      <div className={styles.modKpis}>
        <div className={styles.modKpi}><span>Aperti</span><strong>{aperti}</strong></div>
        <div className={styles.modKpi}><span>Occupati</span><strong>{occupati}</strong></div>
        <div className={styles.modKpi}><span>Totali</span><strong>{tavoli.length}</strong></div>
      </div>
      <div className={styles.modTable}>
        <div className={styles.modTableHead} style={{ gridTemplateColumns: "60px 90px 1fr 110px 70px" }}>
          <div>Tav.</div><div>Sala</div><div>Cliente</div><div>Stato</div><div style={{textAlign:"right"}}>Pax</div>
        </div>
        {tavoli.map((t) => {
          const s = STATI[t.stato];
          return (
            <button key={t.id} type="button" onClick={() => ciclo(t.id)} className={styles.modTableRow} style={{ gridTemplateColumns: "60px 90px 1fr 110px 70px" }}>
              <div className={styles.modTableId}>{t.id}</div>
              <div className={styles.modTableMuted}>{t.sala}</div>
              <div>{t.cliente}</div>
              <div><span className={`pill pill-${s.pill}`}>{s.label}</span></div>
              <div className={styles.modTableMuted} style={{textAlign:"right"}}>{t.coperti || "—"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============== Page: Ordini ============== */

type Ord = { id: string; tavolo: string; voci: string; tot: number; stato: "in-corso" | "consegnato" };

function PageOrdini() {
  const [ordini, setOrdini] = useState<Ord[]>([
    { id: "#A21", tavolo: "T-11", voci: "Bottiglia + 4 mixer", tot: 180, stato: "in-corso" },
    { id: "#A20", tavolo: "T-04", voci: "2 long drink", tot: 24, stato: "consegnato" },
    { id: "#A19", tavolo: "T-18", voci: "Spritz round", tot: 36, stato: "in-corso" },
  ]);
  const VOCI = ["Round spritz", "Long drink ×2", "Bottiglia base", "Shot ×4", "Soft drinks"];
  const TAVOLI = ["T-04", "T-07", "T-11", "T-14", "T-18"];
  const aggiungi = () => {
    const i = ordini.length;
    setOrdini((p) => [
      { id: `#A${22 + i}`, tavolo: TAVOLI[i % TAVOLI.length] ?? "T-07", voci: VOCI[i % VOCI.length] ?? "Round", tot: 30 + (i % 5) * 18, stato: "in-corso" as const },
      ...p,
    ]);
  };
  const consegna = (id: string) =>
    setOrdini((p) => p.map((o) => (o.id === id ? { ...o, stato: "consegnato" as const } : o)));
  const totLive = ordini.filter((o) => o.stato === "in-corso").reduce((a, o) => a + o.tot, 0);
  return (
    <div>
      <div className={styles.modKpis}>
        <div className={styles.modKpi}><span>Aperti</span><strong>{ordini.filter((o)=>o.stato==="in-corso").length}</strong></div>
        <div className={styles.modKpi}><span>Consegnati</span><strong>{ordini.filter((o)=>o.stato==="consegnato").length}</strong></div>
        <div className={styles.modKpi}><span>Live</span><strong>€{totLive}</strong></div>
      </div>
      <div className={styles.modActionsRow}>
        <button type="button" onClick={aggiungi} className={styles.modBtn}>+ Nuovo ordine</button>
      </div>
      <div className={`${styles.modTable} ${styles.modTableScroll}`}>
        <div className={styles.modTableHead} style={{ gridTemplateColumns: "70px 70px 1fr 80px 110px", position: "sticky", top: 0, zIndex: 1 }}>
          <div>Ordine</div><div>Tav.</div><div>Voci</div><div style={{textAlign:"right"}}>Tot.</div><div style={{textAlign:"right"}}>Stato</div>
        </div>
        {ordini.map((o) => (
          <div key={o.id} className={styles.modTableRowStatic} style={{ gridTemplateColumns: "70px 70px 1fr 80px 110px" }}>
            <div className={styles.modTableId}>{o.id}</div>
            <div className={styles.modTableMuted}>{o.tavolo}</div>
            <div>{o.voci}</div>
            <div className={styles.modTableMuted} style={{textAlign:"right"}}>€{o.tot}</div>
            <div style={{textAlign:"right"}}>
              {o.stato === "consegnato" ? (
                <span className="pill pill-success">Consegnato</span>
              ) : (
                <button type="button" onClick={() => consegna(o.id)} className={styles.modInlineBtn}>Consegna</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============== Page: PR ============== */

type Pr = { id: string; nome: string; ospiti: number; pr: string; stato: "da-confermare" | "ok" | "no" };

function PagePR() {
  const [richieste, setRichieste] = useState<Pr[]>([
    { id: "p1", nome: "Marco Bianchi", ospiti: 4, pr: "Luca", stato: "da-confermare" },
    { id: "p2", nome: "Giulia Rossi", ospiti: 2, pr: "Luca", stato: "ok" },
    { id: "p3", nome: "Andrea Verdi", ospiti: 5, pr: "Sofia", stato: "da-confermare" },
    { id: "p4", nome: "Sara Conte", ospiti: 3, pr: "Sofia", stato: "no" },
    { id: "p5", nome: "Davide Ferri", ospiti: 6, pr: "Luca", stato: "da-confermare" },
  ]);
  const set = (id: string, stato: Pr["stato"]) =>
    setRichieste((p) => p.map((r) => (r.id === id ? { ...r, stato } : r)));
  const ok = richieste.filter((r) => r.stato === "ok").length;
  const inAttesa = richieste.filter((r) => r.stato === "da-confermare").length;
  return (
    <div>
      <div className={styles.modKpis}>
        <div className={styles.modKpi}><span>Confermati</span><strong>{ok}</strong></div>
        <div className={styles.modKpi}><span>In attesa</span><strong>{inAttesa}</strong></div>
        <div className={styles.modKpi}><span>Pax</span><strong>{richieste.filter((r)=>r.stato==="ok").reduce((a,r)=>a+r.ospiti,0)}</strong></div>
      </div>
      <div className={styles.modTable}>
        <div className={styles.modTableHead} style={{ gridTemplateColumns: "1fr 60px 80px 150px" }}>
          <div>Nome</div><div style={{textAlign:"right"}}>Pax</div><div>PR</div><div style={{textAlign:"right"}}>Stato</div>
        </div>
        {richieste.map((r) => (
          <div key={r.id} className={styles.modTableRowStatic} style={{ gridTemplateColumns: "1fr 60px 80px 150px" }}>
            <div className={styles.modTableId}>{r.nome}</div>
            <div className={styles.modTableMuted} style={{textAlign:"right"}}>{r.ospiti}</div>
            <div className={styles.modTableMuted}>{r.pr}</div>
            <div style={{textAlign:"right", display:"flex", gap:6, justifyContent:"flex-end"}}>
              {r.stato === "ok" && <span className="pill pill-success">In lista</span>}
              {r.stato === "no" && <span className="pill pill-danger">Rifiutato</span>}
              {r.stato === "da-confermare" && (
                <>
                  <button type="button" onClick={() => set(r.id, "ok")} className={styles.modInlineBtn}>OK</button>
                  <button type="button" onClick={() => set(r.id, "no")} className={`${styles.modInlineBtn} ${styles.modInlineBtnGhost}`}>No</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============== Page: Piantina (drag+drop) ============== */

type FpTable = { id: string; x: number; y: number; nome: string; pax: number; prezzo: number };

function PagePiantina() {
  const [tavoli, setTavoli] = useState<FpTable[]>([
    { id: "T-1", x: 60, y: 50, nome: "Bianchi", pax: 4, prezzo: 200 },
    { id: "T-2", x: 220, y: 90, nome: "Rossi", pax: 2, prezzo: 120 },
    { id: "T-3", x: 380, y: 50, nome: "Verdi", pax: 6, prezzo: 320 },
    { id: "T-4", x: 130, y: 180, nome: "—", pax: 0, prezzo: 0 },
    { id: "T-5", x: 320, y: 200, nome: "Conte", pax: 3, prezzo: 160 },
  ]);
  const [selected, setSelected] = useState<string | null>("T-2");
  const [dragId, setDragId] = useState<string | null>(null);
  const dragRef = useRef<{ ox: number; oy: number; sx: number; sy: number; moved: boolean }>({ ox: 0, oy: 0, sx: 0, sy: 0, moved: false });
  const containerRef = useRef<HTMLDivElement | null>(null);

  const onDown = (e: React.PointerEvent, t: FpTable) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { ox: e.clientX - rect.left - t.x, oy: e.clientY - rect.top - t.y, sx: e.clientX, sy: e.clientY, moved: false };
    setDragId(t.id);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragId) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = Math.abs(e.clientX - dragRef.current.sx);
    const dy = Math.abs(e.clientY - dragRef.current.sy);
    if (dx > 4 || dy > 4) dragRef.current.moved = true;
    const nx = Math.max(0, Math.min(rect.width - 70, e.clientX - rect.left - dragRef.current.ox));
    const ny = Math.max(0, Math.min(rect.height - 50, e.clientY - rect.top - dragRef.current.oy));
    setTavoli((p) => p.map((t) => (t.id === dragId ? { ...t, x: nx, y: ny } : t)));
  };
  const onUp = (e: React.PointerEvent, t: FpTable) => {
    if (!dragRef.current.moved) {
      setSelected(t.id);
    }
    setDragId(null);
  };

  const sel = tavoli.find((t) => t.id === selected);
  const updSel = (k: keyof FpTable, v: string) => {
    if (!sel) return;
    setTavoli((p) =>
      p.map((t) =>
        t.id === sel.id
          ? { ...t, [k]: k === "pax" || k === "prezzo" ? Math.max(0, parseInt(v || "0", 10) || 0) : v }
          : t,
      ),
    );
  };

  return (
    <div className={styles.modPiantina}>
      <div ref={containerRef} className={styles.modPiantinaCanvas} onPointerMove={onMove}>
        <div className={styles.modPiantinaGrid} aria-hidden />
        <div className={styles.modPiantinaLabel} style={{ left: 12, top: 12 }}>Sala 1</div>
        {tavoli.map((t) => {
          const occ = t.pax > 0;
          return (
            <button
              key={t.id}
              type="button"
              onPointerDown={(e) => onDown(e, t)}
              onPointerUp={(e) => onUp(e, t)}
              className={`${styles.modPiantinaTable} ${occ ? styles.modPiantinaTableOcc : ""} ${selected === t.id ? styles.modPiantinaTableSel : ""}`}
              style={{ left: t.x, top: t.y, cursor: dragId === t.id ? "grabbing" : "grab" }}
              aria-label={`Tavolo ${t.id}`}
            >
              <span>{t.id}</span>
              <small>{occ ? `${t.pax}p` : "libero"}</small>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className={styles.modPiantinaPopover}>
          <div className={styles.modPiantinaPopoverHead}>
            <strong>{sel.id}</strong>
            <button type="button" className={styles.modPiantinaPopoverClose} onClick={() => setSelected(null)} aria-label="Chiudi">×</button>
          </div>
          <label className={styles.modField}>
            <span>Nome</span>
            <input value={sel.nome} onChange={(e) => updSel("nome", e.target.value)} />
          </label>
          <label className={styles.modField}>
            <span>Pax</span>
            <input type="number" min={0} value={sel.pax} onChange={(e) => updSel("pax", e.target.value)} />
          </label>
          <label className={styles.modField}>
            <span>Prezzo</span>
            <input type="number" min={0} value={sel.prezzo} onChange={(e) => updSel("prezzo", e.target.value)} />
          </label>
        </div>
      )}
    </div>
  );
}

/* ============== Page: Magazzino ============== */

type Stock = { id: string; nome: string; qty: number; soglia: number; cat: string };

function PageMagazzino() {
  const [items, setItems] = useState<Stock[]>([
    { id: "m1", nome: "Vodka 70cl", qty: 18, soglia: 6, cat: "Distillati" },
    { id: "m2", nome: "Gin premium 70cl", qty: 4, soglia: 6, cat: "Distillati" },
    { id: "m3", nome: "Tonica fever 20cl", qty: 96, soglia: 24, cat: "Mixer" },
    { id: "m4", nome: "Spumante metodo classico", qty: 12, soglia: 6, cat: "Bollicine" },
    { id: "m5", nome: "Birra IPA 33cl", qty: 32, soglia: 24, cat: "Birra" },
    { id: "m6", nome: "Lime fresco (kg)", qty: 2, soglia: 4, cat: "Frutta" },
  ]);
  const [selectedId, setSelectedId] = useState<string | null>("m2");
  const carica = (id: string, n: number) =>
    setItems((p) => p.map((i) => (i.id === id ? { ...i, qty: i.qty + n } : i)));
  const consuma = (id: string, n: number) =>
    setItems((p) => p.map((i) => (i.id === id ? { ...i, qty: Math.max(0, i.qty - n) } : i)));
  const sel = items.find((i) => i.id === selectedId) || null;
  const stat = (i: Stock) => (i.qty === 0 ? "danger" : i.qty < i.soglia ? "warning" : "success");
  const lab = (i: Stock) => (i.qty === 0 ? "Finito" : i.qty < i.soglia ? "Sotto soglia" : "Ok");
  return (
    <div>
      <div className={styles.modKpis}>
        <div className={styles.modKpi}><span>SKU</span><strong>{items.length}</strong></div>
        <div className={styles.modKpi}><span>Sotto soglia</span><strong>{items.filter((i)=>i.qty<i.soglia).length}</strong></div>
        <div className={styles.modKpi}><span>Finiti</span><strong>{items.filter((i)=>i.qty===0).length}</strong></div>
      </div>
      <div className={styles.modTable}>
        <div className={styles.modTableHead} style={{ gridTemplateColumns: "1fr 90px 60px 1fr 100px" }}>
          <div>Articolo</div><div>Categoria</div><div style={{textAlign:"right"}}>Qty</div><div>Scorte</div><div style={{textAlign:"right"}}>Stato</div>
        </div>
        {items.map((i) => {
          const pct = Math.min(100, Math.round((i.qty / Math.max(i.soglia * 3, 1)) * 100));
          const isSel = selectedId === i.id;
          return (
            <button
              key={i.id}
              type="button"
              onClick={() => setSelectedId(i.id)}
              className={`${styles.modTableRowStatic} ${styles.modTableRowSelectable} ${isSel ? styles.modTableRowSelected : ""}`}
              style={{ gridTemplateColumns: "1fr 90px 60px 1fr 100px", background: "transparent", border: 0, borderBottom: "1px solid var(--line)", color: "inherit", textAlign: "left", fontFamily: "inherit", padding: "9px 12px", cursor: "pointer", width: "100%" }}
            >
              <div className={styles.modTableId}>{i.nome}</div>
              <div className={styles.modTableMuted}>{i.cat}</div>
              <div className={styles.modTableMuted} style={{textAlign:"right"}}>{i.qty}</div>
              <div className={styles.modBar}><div className={styles.modBarFill} data-stat={stat(i)} style={{ width: `${pct}%` }} /></div>
              <div style={{textAlign:"right", display:"flex", gap:6, justifyContent:"flex-end", alignItems:"center"}}>
                <span className={`pill pill-${stat(i)}`}>{lab(i)}</span>
              </div>
            </button>
          );
        })}
      </div>
      <div
        className={styles.modActionsRow}
        style={{ marginTop: 16, alignItems: "center" }}
      >
        {sel ? (
          <>
            <span className={styles.modSelLabel}>Selezionato: <strong>{sel.nome}</strong></span>
            <button type="button" onClick={() => carica(sel.id, 6)} className={styles.modBtn}>+6</button>
            <button type="button" onClick={() => carica(sel.id, 1)} className={`${styles.modBtn} ${styles.modBtnGhost}`}>+1</button>
            <button type="button" onClick={() => consuma(sel.id, 1)} className={`${styles.modBtn} ${styles.modBtnGhost}`}>−1</button>
          </>
        ) : (
          <span className={styles.modSelLabel}>Seleziona un articolo dalla lista per caricare/consumare.</span>
        )}
        <span className={styles.modActionsSpacer} aria-hidden />
        <button
          type="button"
          className={`${styles.modBtn} ${styles.modBtnAccent}`}
          title="Demo fittizia: in produzione caricherai una foto della bolla e l'OCR estrae i prodotti."
          onClick={(e) => e.preventDefault()}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ marginRight: 6, verticalAlign: -2 }}>
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M3 9h18" />
            <path d="M9 21V9" />
          </svg>
          Aggiungi prodotto / OCR
        </button>
      </div>
    </div>
  );
}

/* ============== Page: Bar (scorte) ============== */

type BarStock = { id: string; nome: string; qty: number; soglia: number };

function PageBar() {
  const [bar, setBar] = useState<BarStock[]>([
    { id: "b1", nome: "Vodka", qty: 5, soglia: 2 },
    { id: "b2", nome: "Gin premium", qty: 1, soglia: 2 },
    { id: "b3", nome: "Tonica", qty: 24, soglia: 8 },
    { id: "b4", nome: "Lime", qty: 0, soglia: 1 },
    { id: "b5", nome: "Birra IPA", qty: 14, soglia: 6 },
    { id: "b6", nome: "Spumante", qty: 3, soglia: 2 },
  ]);
  const consuma = (id: string) =>
    setBar((p) => p.map((b) => (b.id === id ? { ...b, qty: Math.max(0, b.qty - 1) } : b)));
  const ricarica = (id: string) =>
    setBar((p) => p.map((b) => (b.id === id ? { ...b, qty: b.qty + 1 } : b)));
  const stat = (b: BarStock) => (b.qty === 0 ? "danger" : b.qty <= b.soglia ? "warning" : "success");
  return (
    <div>
      <div className={styles.modBarGrid}>
        {bar.map((b) => (
          <div key={b.id} className={styles.modBarCard} data-stat={stat(b)}>
            <div className={styles.modBarCardHead}>
              <span className={styles.modBarCardName}>{b.nome}</span>
              <span className={`pill pill-${stat(b)}`}>{b.qty === 0 ? "Finita" : b.qty <= b.soglia ? "Bassa" : "Ok"}</span>
            </div>
            <div className={styles.modBarCardQty}>
              <strong>{b.qty}</strong>
              <span>·  soglia {b.soglia}</span>
            </div>
            <div className={styles.modBarCardActions}>
              <button type="button" onClick={() => consuma(b.id)} className={`${styles.modInlineBtn} ${styles.modInlineBtnGhost}`}>−1</button>
              <button type="button" onClick={() => ricarica(b.id)} className={styles.modInlineBtn}>+1</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============== Page: Ruoli ============== */

type RuoloKey = "owner" | "manager" | "staff" | "pr";
type Membro = { id: string; nome: string; email: string; ruolo: RuoloKey };

const RUOLI: Record<RuoloKey, string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
  pr: "PR",
};

function PageRuoli() {
  const [staff, setStaff] = useState<Membro[]>([
    { id: "u1", nome: "Omar S.", email: "omar@sirio.it", ruolo: "owner" },
    { id: "u2", nome: "Luca P.", email: "luca@sirio.it", ruolo: "manager" },
    { id: "u3", nome: "Sofia M.", email: "sofia@sirio.it", ruolo: "pr" },
    { id: "u4", nome: "Davide R.", email: "davide@sirio.it", ruolo: "staff" },
    { id: "u5", nome: "Marta L.", email: "marta@sirio.it", ruolo: "staff" },
  ]);
  const cambia = (id: string, r: RuoloKey) =>
    setStaff((p) => p.map((m) => (m.id === id ? { ...m, ruolo: r } : m)));
  return (
    <div>
      <div className={styles.modKpis}>
        <div className={styles.modKpi}><span>Membri</span><strong>{staff.length}</strong></div>
        <div className={styles.modKpi}><span>Manager</span><strong>{staff.filter((m)=>m.ruolo==="manager").length}</strong></div>
        <div className={styles.modKpi}><span>PR</span><strong>{staff.filter((m)=>m.ruolo==="pr").length}</strong></div>
      </div>
      <div className={styles.modTable}>
        <div className={styles.modTableHead} style={{ gridTemplateColumns: "32px 1fr 1fr 130px" }}>
          <div></div><div>Nome</div><div>Email</div><div style={{textAlign:"right"}}>Ruolo</div>
        </div>
        {staff.map((m) => {
          const initials = m.nome.split(" ").map((s) => s[0]).filter(Boolean).slice(0, 2).join("");
          return (
            <div key={m.id} className={styles.modTableRowStatic} style={{ gridTemplateColumns: "32px 1fr 1fr 130px" }}>
              <div><span className={styles.modAvatar}>{initials}</span></div>
              <div className={styles.modTableId}>{m.nome}</div>
              <div className={styles.modTableMuted}>{m.email}</div>
              <div style={{textAlign:"right"}}>
                <select
                  value={m.ruolo}
                  onChange={(e) => cambia(m.id, e.target.value as RuoloKey)}
                  className={styles.modSelect}
                >
                  {Object.entries(RUOLI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
