"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { WarehouseZone } from "@/db/schema";
import type { StockWithProduct } from "@/repos/warehouse-stock.repo";
import type { StandardWithProduct } from "@/repos/zone-product-standards.repo";
import { PRODUCT_CATEGORY_LABELS, type ProductCategory } from "@/lib/products/categories";
import { StockTransferModal } from "@/components/warehouse/StockTransferModal";
import { StockAdjustModal } from "@/components/warehouse/StockAdjustModal";

type Props = {
  clubSlug: string;
  canEdit: boolean;
  zone: WarehouseZone;
  initialStock: StockWithProduct[];
  initialMainStock: StockWithProduct[];
  initialStandards: StandardWithProduct[];
};

// Esito della generazione distinta (TS-2.4 punto 1).
type PickListResultNotice =
  | { kind: "created"; itemCount: number }
  | { kind: "info"; message: string }
  | { kind: "error"; message: string };

// Proposta AI di adeguamento standard (TS-2.4 punto 6, G-08: l'AI propone, decide una persona).
type ParAdjustProposal = {
  productId: string;
  productName: string;
  currentStandardQty: number;
  suggestedStandardQty: number;
  reason: string;
};

type ParAdjustSuggestion = {
  proposals: ParAdjustProposal[];
  summary: string;
  aiRequestId: string;
  periodDays: number;
};

export function ZoneDetailClient({
  clubSlug,
  canEdit,
  zone,
  initialStock,
  initialMainStock,
  initialStandards,
}: Props) {
  const [stock, setStock] = useState<StockWithProduct[]>(initialStock);
  const [mainStock, setMainStock] = useState<StockWithProduct[]>(initialMainStock);
  const [transferModal, setTransferModal] = useState<boolean>(false);
  const [transferForm, setTransferForm] = useState<{ productId: string; quantity: string }>({
    productId: "",
    quantity: "1",
  });
  const [defaultModal, setDefaultModal] = useState<StockWithProduct | null>(null);
  const [defaultValue, setDefaultValue] = useState<string>("");
  // Step 18: secondo input nel modale "Default e soglia".
  const [thresholdValue, setThresholdValue] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Trasferimento USCITA (Step 15-sexies).
  const [outboundTransfer, setOutboundTransfer] = useState<StockWithProduct | null>(null);
  // Rettifica manuale (Step 17).
  const [adjustTarget, setAdjustTarget] = useState<StockWithProduct | null>(null);

  // Standard di zona (TS-2.4 punto 1): quante bottiglie a inizio serata.
  const [standards, setStandards] = useState<StandardWithProduct[]>(initialStandards);
  // Bozze degli input inline, per productId (salvataggio su blur/Enter).
  const [standardDrafts, setStandardDrafts] = useState<Record<string, string>>({});
  const [standardsError, setStandardsError] = useState<string | null>(null);
  // Modale "+ Aggiungi standard".
  const [standardModal, setStandardModal] = useState<boolean>(false);
  const [standardForm, setStandardForm] = useState<{ productId: string; qty: string }>({
    productId: "",
    qty: "",
  });
  const [standardModalError, setStandardModalError] = useState<string | null>(null);
  // Generazione distinta per questa zona.
  const [generatingPickList, setGeneratingPickList] = useState<boolean>(false);
  const [pickListResult, setPickListResult] = useState<PickListResultNotice | null>(null);

  // Suggerimento AI degli standard (TS-2.4 punto 6, G-08).
  const [suggesting, setSuggesting] = useState<boolean>(false);
  const [suggestion, setSuggestion] = useState<ParAdjustSuggestion | null>(null);
  // Bozze dei valori proposti nel modale, per productId (modificabili prima di applicare).
  const [suggestionDrafts, setSuggestionDrafts] = useState<Record<string, string>>({});
  const [suggestError, setSuggestError] = useState<{
    message: string;
    consentRequired: boolean;
  } | null>(null);
  // Esito testuale dopo la chiusura del modale (applicato / nessuna modifica).
  const [suggestNotice, setSuggestNotice] = useState<string | null>(null);
  const [applyingSuggestion, setApplyingSuggestion] = useState<boolean>(false);
  const [suggestionModalError, setSuggestionModalError] = useState<string | null>(null);

  // ESC chiude qualunque modale
  useEffect(() => {
    if (!transferModal && !defaultModal) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setTransferModal(false);
        setDefaultModal(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [transferModal, defaultModal]);

  // ESC chiude il modale "+ Aggiungi standard" (TS-2.4)
  useEffect(() => {
    if (!standardModal) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setStandardModal(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [standardModal]);

  // ESC chiude il modale del suggerimento AI (TS-2.4 punto 6)
  useEffect(() => {
    if (!suggestion) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSuggestion(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [suggestion]);

  const refetchZone = useCallback(async () => {
    const [zoneRes, mainRes] = await Promise.all([
      fetch(`/api/club/${clubSlug}/warehouse-zones/${zone.id}`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(`/api/club/${clubSlug}/warehouse-main`, {
        credentials: "include",
        cache: "no-store",
      }),
    ]);
    const zJson = await zoneRes.json().catch(() => null);
    const mJson = await mainRes.json().catch(() => null);
    if (zoneRes.ok && zJson?.ok && zJson.data?.stock) {
      setStock(zJson.data.stock as StockWithProduct[]);
    }
    if (mainRes.ok && mJson?.ok && mJson.data?.stock) {
      setMainStock(mJson.data.stock as StockWithProduct[]);
    }
  }, [clubSlug, zone.id]);

  // Prodotti disponibili nel centrale (con disponibilità > 0)
  const availableInMain = useMemo(
    () => mainStock.filter((s) => s.quantity - s.qtyReserved > 0 && s.productActive),
    [mainStock]
  );

  // Standard per productId (TS-2.4): lookup rapido per la colonna della tabella.
  const standardByProduct = useMemo(
    () => new Map(standards.map((st) => [st.productId, st])),
    [standards]
  );

  // Standard su prodotti senza riga stock nella zona ("Standard senza giacenza").
  const orphanStandards = useMemo(() => {
    const inStock = new Set(stock.map((s) => s.productId));
    return standards.filter((st) => !inStock.has(st.productId));
  }, [standards, stock]);

  // Prodotti del magazzino centrale proponibili per un nuovo standard.
  const standardCandidates = useMemo(() => {
    const withStandard = new Set(standards.map((st) => st.productId));
    return mainStock.filter((m) => !withStandard.has(m.productId));
  }, [mainStock, standards]);

  function openTransfer() {
    setTransferForm({
      productId: availableInMain[0]?.productId ?? "",
      quantity: "1",
    });
    setError(null);
    setTransferModal(true);
  }

  function openDefault(row: StockWithProduct) {
    setDefaultValue(row.defaultQuantity != null ? String(row.defaultQuantity) : "");
    setThresholdValue(row.lowThreshold != null ? String(row.lowThreshold) : "");
    setError(null);
    setDefaultModal(row);
  }

  /**
   * Salva (upsert) lo standard di un prodotto; input vuoto = rimozione.
   * Ritorna il messaggio di errore, o null a successo (stato locale già aggiornato).
   */
  async function saveStandard(productId: string, raw: string): Promise<string | null> {
    const trimmed = raw.trim();
    let qty: number | null = null;
    if (trimmed !== "") {
      const n = Number.parseInt(trimmed, 10);
      if (!Number.isFinite(n) || n < 0) {
        return "Standard deve essere un intero ≥ 0 (o vuoto per rimuoverlo)";
      }
      qty = n;
    }
    const res = await fetch(`/api/club/${clubSlug}/warehouse-zones/${zone.id}/standards`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ entries: [{ productId, standardQty: qty }] }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return typeof json?.error?.message === "string"
        ? json.error.message
        : "Errore durante il salvataggio dello standard";
    }
    setStandards((prev) => {
      if (qty === null) return prev.filter((st) => st.productId !== productId);
      if (prev.some((st) => st.productId === productId)) {
        return prev.map((st) => (st.productId === productId ? { ...st, standardQty: qty } : st));
      }
      // Nuovo standard: copio i campi prodotto dalla riga stock di zona o del centrale.
      const source =
        stock.find((s) => s.productId === productId) ??
        mainStock.find((s) => s.productId === productId);
      const newRow: StandardWithProduct = {
        id: `tmp-${Math.random().toString(36).slice(2)}`,
        zoneId: zone.id,
        productId,
        standardQty: qty,
        productName: source?.productName ?? "?",
        productVolumeLabel: source?.productVolumeLabel ?? null,
        productPackSize: source?.productPackSize ?? null,
        productActive: source?.productActive ?? true,
      };
      return [...prev, newRow].sort((a, b) => a.productName.localeCompare(b.productName));
    });
    return null;
  }

  /** Commit della bozza inline (blur/Enter): salva solo se il valore è cambiato. */
  async function commitStandardDraft(productId: string) {
    const draft = standardDrafts[productId];
    if (draft === undefined) return;
    const std = standardByProduct.get(productId);
    const currentStr = std ? String(std.standardQty) : "";
    if (draft.trim() === currentStr) {
      setStandardDrafts((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      return;
    }
    const err = await saveStandard(productId, draft);
    if (err) {
      // La bozza resta nell'input così l'utente può correggere.
      setStandardsError(err);
      return;
    }
    setStandardsError(null);
    setStandardDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }

  /** Input inline dello standard (colonna tabella e lista "senza giacenza"). */
  function renderStandardInput(productId: string, productName: string) {
    const std = standardByProduct.get(productId);
    return (
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        size={4}
        className={styles.modalFieldInput}
        value={standardDrafts[productId] ?? (std ? String(std.standardQty) : "")}
        onChange={(e) => {
          const v = e.target.value;
          setStandardDrafts((prev) => ({ ...prev, [productId]: v }));
        }}
        onBlur={() => void commitStandardDraft(productId)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        placeholder="—"
        aria-label={`Standard per ${productName}`}
      />
    );
  }

  function openStandardModal() {
    setStandardForm({ productId: standardCandidates[0]?.productId ?? "", qty: "" });
    setStandardModalError(null);
    setStandardModal(true);
  }

  async function handleStandardModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStandardModalError(null);
    if (!standardForm.productId) {
      setStandardModalError("Seleziona un prodotto");
      return;
    }
    if (standardForm.qty.trim() === "") {
      setStandardModalError("Indica la quantità standard");
      return;
    }
    const err = await saveStandard(standardForm.productId, standardForm.qty);
    if (err) {
      setStandardModalError(err);
      return;
    }
    setStandardModal(false);
  }

  /** Genera la distinta di prelievo per questa zona dai delta standard − giacenza. */
  async function handleGeneratePickList() {
    setGeneratingPickList(true);
    setPickListResult(null);
    try {
      const res = await fetch(`/api/club/${clubSlug}/pick-lists`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        credentials: "include",
        body: JSON.stringify({ zoneId: zone.id, origin: "manual" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          typeof json?.error?.message === "string"
            ? json.error.message
            : "Errore durante la generazione della distinta";
        setPickListResult({ kind: "error", message: msg });
        return;
      }
      const summary = Array.isArray(json.data?.generated) ? json.data.generated[0] : undefined;
      if (summary?.created) {
        const count = typeof summary.itemCount === "number" ? summary.itemCount : 0;
        setPickListResult({ kind: "created", itemCount: count });
      } else if (summary?.skippedReason === "NO_DELTA") {
        setPickListResult({ kind: "info", message: "La zona è già a standard" });
      } else {
        setPickListResult({ kind: "info", message: "Nessuna distinta generata" });
      }
    } finally {
      setGeneratingPickList(false);
    }
  }

  /**
   * Chiede all'AI una proposta di standard dai consumi reali (TS-2.4 punto 6).
   * Non applica nulla (G-08): la risposta apre un modale in cui una persona
   * rivede, corregge e conferma.
   */
  async function handleSuggestStandards() {
    setSuggesting(true);
    setSuggestError(null);
    setSuggestNotice(null);
    try {
      const res = await fetch(
        `/api/club/${clubSlug}/warehouse-zones/${zone.id}/standards/suggest`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({}),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const code = typeof json?.error?.code === "string" ? json.error.code : null;
        const msg =
          typeof json?.error?.message === "string"
            ? json.error.message
            : "Errore durante la richiesta del suggerimento AI";
        setSuggestError({ message: msg, consentRequired: code === "AI_CONSENT_REQUIRED" });
        return;
      }
      const data = json.data as {
        result: { proposals: ParAdjustProposal[]; summary: string };
        aiRequestId: string;
        periodDays: number;
      };
      // Precompilo le bozze con i valori proposti (l'utente può correggerli).
      setSuggestionDrafts(
        Object.fromEntries(
          data.result.proposals.map((p) => [p.productId, String(p.suggestedStandardQty)])
        )
      );
      setSuggestionModalError(null);
      setSuggestion({
        proposals: data.result.proposals,
        summary: data.result.summary,
        aiRequestId: data.aiRequestId,
        periodDays: data.periodDays,
      });
    } finally {
      setSuggesting(false);
    }
  }

  /**
   * Applica il suggerimento AI: PUT solo delle righe il cui valore (eventualmente
   * corretto a mano) differisce dallo standard attuale, con aiRequestId per l'audit.
   */
  async function handleApplySuggestion() {
    if (!suggestion) return;
    setSuggestionModalError(null);

    const entries: { productId: string; standardQty: number }[] = [];
    for (const p of suggestion.proposals) {
      const raw = (suggestionDrafts[p.productId] ?? String(p.suggestedStandardQty)).trim();
      const n = Number.parseInt(raw, 10);
      if (!Number.isFinite(n) || n < 0) {
        setSuggestionModalError(`Valore non valido per ${p.productName}: intero ≥ 0`);
        return;
      }
      if (n !== p.currentStandardQty) {
        entries.push({ productId: p.productId, standardQty: n });
      }
    }
    if (entries.length === 0) {
      setSuggestion(null);
      setSuggestNotice("Nessuna modifica da applicare");
      return;
    }

    setApplyingSuggestion(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/warehouse-zones/${zone.id}/standards`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ entries, aiRequestId: suggestion.aiRequestId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setSuggestionModalError(
          typeof json?.error?.message === "string"
            ? json.error.message
            : "Errore durante l'applicazione del suggerimento"
        );
        return;
      }
      // Upsert locale, stesso pattern del salvataggio inline (saveStandard).
      const nameByProduct = new Map(suggestion.proposals.map((p) => [p.productId, p.productName]));
      setStandards((prev) => {
        const next = [...prev];
        for (const entry of entries) {
          const idx = next.findIndex((st) => st.productId === entry.productId);
          if (idx >= 0) {
            next[idx] = { ...next[idx], standardQty: entry.standardQty };
            continue;
          }
          // Nuovo standard: copio i campi prodotto dalla riga stock di zona o del centrale.
          const source =
            stock.find((s) => s.productId === entry.productId) ??
            mainStock.find((s) => s.productId === entry.productId);
          next.push({
            id: `tmp-${Math.random().toString(36).slice(2)}`,
            zoneId: zone.id,
            productId: entry.productId,
            standardQty: entry.standardQty,
            productName: source?.productName ?? nameByProduct.get(entry.productId) ?? "?",
            productVolumeLabel: source?.productVolumeLabel ?? null,
            productPackSize: source?.productPackSize ?? null,
            productActive: source?.productActive ?? true,
          });
        }
        return next.sort((a, b) => a.productName.localeCompare(b.productName));
      });
      setSuggestion(null);
      setSuggestNotice(`Standard aggiornati dal suggerimento AI (${entries.length} prodotti)`);
    } finally {
      setApplyingSuggestion(false);
    }
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!transferForm.productId) {
      setError("Seleziona un prodotto");
      return;
    }
    const qty = Number.parseInt(transferForm.quantity, 10);
    if (!Number.isFinite(qty) || qty < 1) {
      setError("Quantità deve essere un intero ≥ 1");
      return;
    }

    const productId = transferForm.productId;
    const mainRow = mainStock.find((s) => s.productId === productId);
    if (!mainRow) {
      setError("Prodotto non disponibile nel magazzino centrale");
      return;
    }
    // Snapshot pre-mutazione per rollback
    const prevMainStock = mainStock;
    const prevStock = stock;
    // Optimistic: decremento mainStock; incremento (o creo) la riga nella zona.
    // mainRow ha tutti i campi prodotto necessari per costruire una nuova riga zona.
    const now = new Date().toISOString();
    setMainStock((prev) =>
      prev.map((s) =>
        s.productId === productId ? { ...s, quantity: s.quantity - qty, updatedAt: now } : s
      )
    );
    setStock((prev) => {
      const existing = prev.find((s) => s.productId === productId);
      if (existing) {
        return prev.map((s) =>
          s.productId === productId ? { ...s, quantity: s.quantity + qty, updatedAt: now } : s
        );
      }
      // Nuova riga: copio i campi prodotto da mainRow, zona = quella corrente.
      const newRow: StockWithProduct = {
        id: `tmp-${Math.random().toString(36).slice(2)}`,
        tenantId: mainRow.tenantId,
        zoneId: zone.id,
        productId: mainRow.productId,
        quantity: qty,
        qtyReserved: 0,
        defaultQuantity: null,
        lowThreshold: null,
        updatedAt: now,
        productName: mainRow.productName,
        productCategory: mainRow.productCategory,
        productImageUrl: mainRow.productImageUrl,
        productVolumeLabel: mainRow.productVolumeLabel,
        productActive: mainRow.productActive,
        productDefaultPriceCents: mainRow.productDefaultPriceCents,
        productMenuVisible: mainRow.productMenuVisible,
        productPackSize: mainRow.productPackSize,
      };
      return [...prev, newRow];
    });
    setTransferModal(false);

    const res = await fetch(
      `/api/club/${clubSlug}/warehouse-zones/${zone.id}/transfer`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ productId, quantity: qty }),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback completo + riapro modale con errore.
      setMainStock(prevMainStock);
      setStock(prevStock);
      const baseMsg = typeof json?.error?.message === "string" ? json.error.message : null;
      const avail = json?.error?.details?.available;
      const msg = avail !== undefined
        ? `${baseMsg ?? "Stock insufficiente"} (disponibili in magazzino centrale: ${avail})`
        : baseMsg ?? "Errore durante lo smistamento";
      setError(msg);
      setTransferModal(true);
      return;
    }
    // Allineo allo stato server (per sincronizzare id reale della nuova riga e
    // qualunque drift, es. se altre transazioni stanno avvenendo in parallelo).
    await refetchZone();
  }

  async function handleDefaultSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!defaultModal) return;
    setError(null);

    // --- Parsing default ---
    let payloadDefault: number | null = null;
    const trimmedD = defaultValue.trim();
    if (trimmedD !== "") {
      const n = Number.parseInt(trimmedD, 10);
      if (!Number.isFinite(n) || n < 0) {
        setError("Default deve essere intero ≥ 0 (o vuoto per rimuoverlo)");
        return;
      }
      payloadDefault = n;
    }

    // --- Parsing soglia (Step 18) ---
    let payloadThreshold: number | null = null;
    const trimmedT = thresholdValue.trim();
    if (trimmedT !== "") {
      const n = Number.parseInt(trimmedT, 10);
      if (!Number.isFinite(n) || n < 0) {
        setError("Soglia deve essere intero ≥ 0 (o vuoto per disattivare l'alert)");
        return;
      }
      payloadThreshold = n;
    }

    const target = defaultModal;
    const prevDefault = target.defaultQuantity;
    const prevThreshold = target.lowThreshold ?? null;

    setStock((prev) =>
      prev.map((s) =>
        s.productId === target.productId
          ? { ...s, defaultQuantity: payloadDefault, lowThreshold: payloadThreshold }
          : s
      )
    );
    setDefaultModal(null);

    const res = await fetch(
      `/api/club/${clubSlug}/warehouse-zones/${zone.id}/stock/${target.productId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          defaultQuantity: payloadDefault,
          lowThreshold: payloadThreshold,
        }),
      }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      setStock((prev) =>
        prev.map((s) =>
          s.productId === target.productId
            ? { ...s, defaultQuantity: prevDefault, lowThreshold: prevThreshold }
            : s
        )
      );
      const msg = typeof json?.error?.message === "string" ? json.error.message : "Errore";
      setError(msg);
      setDefaultModal(target);
    }
  }

  return (
    <section>
      <header className={styles.zoneDetailHeader}>
        <div>
          <Link href={`/app/club/${clubSlug}/magazzino/zone`} className={styles.backLink}>
            ← Tutte le zone
          </Link>
          <h2 className={styles.zoneDetailTitle}>{zone.name}</h2>
          <div className={styles.zoneDetailMeta}>
            {zone.activeForOrders ? (
              <span className={styles.badgeActive}>Attiva per ordini</span>
            ) : (
              <span className={styles.badgeArchived}>Non attiva per ordini</span>
            )}
          </div>
        </div>
        <div className={styles.catalogoActions}>
          {canEdit && standards.length > 0 ? (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => void handleGeneratePickList()}
              disabled={generatingPickList}
            >
              {generatingPickList ? "Generazione…" : "Genera distinta per questa zona"}
            </button>
          ) : null}
          {canEdit && standards.length > 0 ? (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => void handleSuggestStandards()}
              disabled={suggesting}
            >
              {suggesting ? "Analizzo i consumi…" : "Suggerimento AI"}
            </button>
          ) : null}
          {canEdit ? (
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={openTransfer}
              disabled={availableInMain.length === 0}
              title={
                availableInMain.length === 0
                  ? "Nessun prodotto disponibile nel magazzino centrale"
                  : undefined
              }
            >
              + Aggiungi dal magazzino
            </button>
          ) : null}
        </div>
      </header>

      {/* Esito generazione distinta (TS-2.4 punto 1) */}
      {pickListResult ? (
        pickListResult.kind === "error" ? (
          <p className={styles.modalError}>{pickListResult.message}</p>
        ) : (
          <p style={{ margin: "8px 0", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>
              {pickListResult.kind === "created"
                ? `Distinta creata (${pickListResult.itemCount} prodotti)`
                : pickListResult.message}
            </span>
            {pickListResult.kind === "created" ? (
              <Link
                href={`/app/club/${clubSlug}/magazzino/distinte`}
                className={styles.btnSecondary}
              >
                Vai alle distinte
              </Link>
            ) : null}
          </p>
        )
      ) : null}

      {/* Errore della richiesta di suggerimento AI (TS-2.4 punto 6) */}
      {suggestError ? (
        <p
          className={styles.modalError}
          style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
        >
          <span>{suggestError.message}</span>
          {suggestError.consentRequired ? (
            <Link
              href={`/app/club/${clubSlug}/impostazioni/ai`}
              className={styles.btnSecondary}
            >
              Vai a Impostazioni AI
            </Link>
          ) : null}
        </p>
      ) : null}

      {/* Esito dell'applicazione del suggerimento AI (TS-2.4 punto 6) */}
      {suggestNotice ? <p style={{ margin: "8px 0" }}>{suggestNotice}</p> : null}

      {stock.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessun prodotto in questa zona.</p>
          {canEdit && availableInMain.length > 0 ? (
            <button type="button" className={styles.btnPrimary} onClick={openTransfer}>
              Smista il primo prodotto dal magazzino centrale
            </button>
          ) : null}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th className={styles.thThumb} aria-label="Foto" />
                <th>Prodotto</th>
                <th>Litraggio</th>
                <th>Categoria</th>
                <th className={styles.tdRight}>Quantità</th>
                <th className={styles.tdRight}>Impegnati</th>
                <th className={styles.tdRight}>Standard</th>
                <th className={styles.tdRight}>Default</th>
                <th className={styles.tdRight}>Soglia</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {stock.map((s) => (
                <tr key={s.id}>
                  <td className={styles.tdThumb}>
                    {s.productImageUrl ? (
                      <img src={s.productImageUrl} alt="" className={styles.productThumb} />
                    ) : (
                      <span className={styles.productThumbPlaceholder} aria-hidden>—</span>
                    )}
                  </td>
                  <td>
                    <div className={styles.cellPrimary}>{s.productName}</div>
                  </td>
                  <td>{s.productVolumeLabel ?? "—"}</td>
                  <td>
                    {PRODUCT_CATEGORY_LABELS[s.productCategory as ProductCategory] ??
                      s.productCategory}
                  </td>
                  <td className={styles.tdRight}>
                    {(() => {
                      const available = s.quantity - s.qtyReserved;
                      const underThreshold =
                        s.lowThreshold != null && available < s.lowThreshold;
                      return (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {underThreshold ? (
                            <span
                              title={`Sotto soglia: disponibile ${available}, soglia ${s.lowThreshold}`}
                              style={{ color: "#f87171", fontWeight: 700 }}
                            >
                              ⚠
                            </span>
                          ) : null}
                          {s.quantity}
                        </span>
                      );
                    })()}
                  </td>
                  <td className={styles.tdRight}>
                    {s.qtyReserved > 0 ? (
                      <span className={styles.subtleNum}>{s.qtyReserved}</span>
                    ) : (
                      <span className={styles.subtleNum}>—</span>
                    )}
                  </td>
                  <td className={styles.tdRight}>
                    {(() => {
                      // Standard di zona (TS-2.4): input inline se editabile, altrimenti valore.
                      if (canEdit) return renderStandardInput(s.productId, s.productName);
                      const std = standardByProduct.get(s.productId);
                      return std ? std.standardQty : "—";
                    })()}
                  </td>
                  <td className={styles.tdRight}>
                    {s.defaultQuantity != null ? s.defaultQuantity : "—"}
                  </td>
                  <td className={styles.tdRight}>
                    {s.lowThreshold != null ? s.lowThreshold : "—"}
                  </td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => setOutboundTransfer(s)}
                        disabled={s.quantity - s.qtyReserved <= 0}
                        title={
                          s.quantity - s.qtyReserved <= 0
                            ? "Nessun pezzo disponibile da spostare"
                            : "Sposta in un'altra zona o nel magazzino centrale"
                        }
                      >
                        Trasferisci
                      </button>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => setAdjustTarget(s)}
                        title="Rettifica manuale (rottura, inventario, omaggio…)"
                      >
                        Rettifica
                      </button>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() => openDefault(s)}
                      >
                        Default
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Errore salvataggio standard inline (TS-2.4) */}
      {standardsError ? <p className={styles.modalError}>{standardsError}</p> : null}

      {/* Standard su prodotti senza riga stock nella zona (TS-2.4) */}
      {orphanStandards.length > 0 ? (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ margin: "0 0 4px", fontSize: 15 }}>Standard senza giacenza</h3>
          <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--muted)" }}>
            Prodotti con standard ma senza stock in questa zona: la distinta li includerà per
            intero.
          </p>
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {orphanStandards.map((st) => (
              <li key={st.productId} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>
                  {st.productName}
                  {st.productVolumeLabel ? ` · ${st.productVolumeLabel}` : ""}
                </span>
                {canEdit ? (
                  renderStandardInput(st.productId, st.productName)
                ) : (
                  <span>{st.standardQty}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Aggiunta di uno standard su un prodotto qualsiasi del catalogo centrale (TS-2.4) */}
      {canEdit ? (
        <div style={{ marginTop: 12 }}>
          <button type="button" className={styles.btnSecondary} onClick={openStandardModal}>
            + Aggiungi standard
          </button>
        </div>
      ) : null}

      {/* Modale smistamento dal magazzino centrale */}
      {transferModal ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setTransferModal(false)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Smistamento dal magazzino centrale"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Aggiungi a {zone.name}</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setTransferModal(false)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleTransferSubmit}>
              <div className={styles.modalBody}>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Prodotto</span>
                  <select
                    className={styles.modalFieldSelect}
                    value={transferForm.productId}
                    onChange={(e) =>
                      setTransferForm((f) => ({ ...f, productId: e.target.value }))
                    }
                    required
                  >
                    {availableInMain.length === 0 ? (
                      <option value="">Nessun prodotto nel magazzino centrale</option>
                    ) : (
                      availableInMain.map((m) => {
                        const avail = m.quantity - m.qtyReserved;
                        return (
                          <option key={m.productId} value={m.productId}>
                            {m.productName}
                            {m.productVolumeLabel ? ` · ${m.productVolumeLabel}` : ""} (disp. {avail})
                          </option>
                        );
                      })
                    )}
                  </select>
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Quantità da spostare</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    value={transferForm.quantity}
                    onChange={(e) =>
                      setTransferForm((f) => ({ ...f, quantity: e.target.value }))
                    }
                    required
                  />
                </label>
                {error ? <p className={styles.modalError}>{error}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setTransferModal(false)}
                  disabled={submitting}
                >
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Smistamento…" : "Sposta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modale nuovo standard (TS-2.4 punto 1) */}
      {standardModal ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setStandardModal(false)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Aggiungi standard"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Aggiungi standard</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setStandardModal(false)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleStandardModalSubmit}>
              <div className={styles.modalBody}>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Prodotto</span>
                  <select
                    className={styles.modalFieldSelect}
                    value={standardForm.productId}
                    onChange={(e) =>
                      setStandardForm((f) => ({ ...f, productId: e.target.value }))
                    }
                    required
                  >
                    {standardCandidates.length === 0 ? (
                      <option value="">Tutti i prodotti hanno già uno standard</option>
                    ) : (
                      standardCandidates.map((m) => (
                        <option key={m.productId} value={m.productId}>
                          {m.productName}
                          {m.productVolumeLabel ? ` · ${m.productVolumeLabel}` : ""}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>
                    Standard (bottiglie a inizio serata)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    value={standardForm.qty}
                    onChange={(e) => setStandardForm((f) => ({ ...f, qty: e.target.value }))}
                    required
                  />
                </label>
                {standardModalError ? (
                  <p className={styles.modalError}>{standardModalError}</p>
                ) : null}
              </div>
              <div className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setStandardModal(false)}
                >
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary}>
                  Salva
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modale suggerimento AI degli standard (TS-2.4 punto 6, G-08: propone, decide una persona) */}
      {suggestion ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setSuggestion(null)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label={`Suggerimento AI — standard di ${zone.name}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Suggerimento AI — standard di {zone.name}</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setSuggestion(null)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <p style={{ margin: "0 0 4px" }}>{suggestion.summary}</p>
              <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--muted)" }}>
                Analisi sugli ultimi {suggestion.periodDays} giorni · L'AI propone, decidi tu.
              </p>
              <div className={styles.tableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Prodotto</th>
                      <th className={styles.tdRight}>Attuale</th>
                      <th className={styles.tdRight}>Proposto</th>
                      <th>Perché</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suggestion.proposals.map((p) => (
                      <tr key={p.productId}>
                        <td>
                          <div className={styles.cellPrimary}>{p.productName}</div>
                        </td>
                        <td className={styles.tdRight}>{p.currentStandardQty}</td>
                        <td className={styles.tdRight}>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            size={4}
                            className={styles.modalFieldInput}
                            value={suggestionDrafts[p.productId] ?? String(p.suggestedStandardQty)}
                            onChange={(e) => {
                              const v = e.target.value;
                              setSuggestionDrafts((prev) => ({ ...prev, [p.productId]: v }));
                            }}
                            aria-label={`Standard proposto per ${p.productName}`}
                          />
                        </td>
                        <td className={styles.cellMuted}>{p.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {suggestionModalError ? (
                <p className={styles.modalError}>{suggestionModalError}</p>
              ) : null}
            </div>
            <div className={styles.modalFoot}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setSuggestion(null)}
                disabled={applyingSuggestion}
              >
                Annulla
              </button>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => void handleApplySuggestion()}
                disabled={applyingSuggestion}
              >
                {applyingSuggestion ? "Applico…" : "Applica"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modale trasferimento USCITA (Step 15-sexies) */}
      <StockTransferModal
        open={outboundTransfer !== null}
        clubSlug={clubSlug}
        prefill={
          outboundTransfer
            ? {
                kind: "outbound",
                fromZoneId: zone.id,
                productId: outboundTransfer.productId,
                productName: outboundTransfer.productName,
                productVolumeLabel: outboundTransfer.productVolumeLabel,
                maxAvailable: outboundTransfer.quantity - outboundTransfer.qtyReserved,
              }
            : undefined
        }
        onClose={() => setOutboundTransfer(null)}
        onSuccess={() => { void refetchZone(); }}
      />

      {/* Modale Rettifica (Step 17) */}
      {adjustTarget ? (
        <StockAdjustModal
          open
          clubSlug={clubSlug}
          prefill={{
            zoneId: zone.id,
            productId: adjustTarget.productId,
            productName: adjustTarget.productName,
            productVolumeLabel: adjustTarget.productVolumeLabel,
            currentQuantity: adjustTarget.quantity,
            qtyReserved: adjustTarget.qtyReserved,
          }}
          onClose={() => setAdjustTarget(null)}
          onSuccess={() => { void refetchZone(); }}
        />
      ) : null}

      {/* Modale modifica default_quantity */}
      {defaultModal ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setDefaultModal(null)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Modifica default e soglia"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Default e soglia</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setDefaultModal(null)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleDefaultSubmit}>
              <div className={styles.modalBody}>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Default (quantità target post-rifornimento)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    autoFocus
                    placeholder="— (vuoto = nessun default)"
                  />
                </label>
                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>
                    Soglia bassa (alert quando disponibile è sotto)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className={styles.modalFieldInput}
                    value={thresholdValue}
                    onChange={(e) => setThresholdValue(e.target.value)}
                    placeholder="— (vuoto = nessun alert)"
                  />
                  <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
                    Quando la disponibilità in zona scende sotto questo numero, il
                    prodotto appare nella tab "Alert". Lascia vuoto per disattivare.
                  </p>
                </label>
                {error ? <p className={styles.modalError}>{error}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setDefaultModal(null)}
                  disabled={submitting}
                >
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : "Salva"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
