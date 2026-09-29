"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "@/modules/club/ui/club.module.css";
import type { LoadListRow } from "@/repos/stock-loads.repo";
import { runOcrOnFile, type OcrResponse } from "./ocrClient";
import { StockTransferModal } from "@/components/warehouse/StockTransferModal";
import { parseVolumeMl, volumeLabelFromMl } from "@/lib/volume";
import { cleanOcrProductName } from "@/lib/product-name";
import { inferBeverageCategory } from "@/lib/beverage-catalog";

type ProductLite = {
  id: string;
  name: string;
  category: string;
  volumeLabel: string | null;
  defaultPriceCents: number;
  /** Pezzi per cassa/cartone se impostato (migration 0048). null = singolo. */
  packSize: number | null;
};

type CategoryLite = { id: string; name: string };
type VolumeLite = { id: string; label: string };

type Props = {
  clubSlug: string;
  canEdit: boolean;
  initialLoads: LoadListRow[];
  products: ProductLite[];
  categories: CategoryLite[];
  volumes: VolumeLite[];
};

type NewProductSubForm = {
  name: string;
  category: string;
  volumeLabel: string;
};

type LineForm = {
  uid: string;
  /** "existing" se l'utente ha scelto un prodotto dal catalogo, "new" se vuole crearlo inline. */
  kind: "existing" | "new";
  /** id del prodotto scelto quando kind="existing". Sentinel "__NEW__" mai persistito. */
  productId: string;
  newProduct: NewProductSubForm;
  /**
   * Quantità inserita dall'utente in unità di carico (es. "10" CT). Stringa per
   * via dell'input HTML. Sempre intero ≥ 1 al submit.
   */
  quantity: string;
  /**
   * Pezzi per cassa/cartone applicato a questa riga. Stringa (per input HTML),
   * vuota = × 1 (singolo). Quando l'OCR estrae packSize dalla rawName oppure il
   * prodotto in catalogo ha packSize impostato, lo pre-popoliamo qui.
   * Il totale pezzi in magazzino = quantity × (packSize || 1).
   */
  packSize: string;
  /**
   * U.M. della bolla (BT bottiglia, CT cartone/collo, PZ, KG, L, …). Pre-popolata
   * dall'OCR, editabile. BT/PZ = prezzo per pezzo; CT = prezzo per cartone, e il
   * pack moltiplica per ottenere i pezzi. "" = non specificata.
   */
  unit: string;
  /** Volume singola unità in ml, dall'OCR. Usato per litraggio nuovo prodotto + display. */
  volumeMl?: number | null;
  /** Prezzo unitario d'acquisto in centesimi, dall'OCR. Mostrato + salvato come riferimento. */
  unitPriceCents?: number | null;
  /**
   * Score 0-100 del fuzzy match OCR quando la riga è stata pre-popolata da una
   * bolla con un match probabile ma SOTTO la soglia di auto-select (80). Usato
   * per mostrare il badge "Match probabile · X%" accanto al dropdown e
   * suggerire all'utente di verificare. null = nessun match (riga manuale o
   * match certo ≥ 80). Azzerato appena l'utente cambia selezione (conferma).
   */
  matchScore?: number | null;
};

const UNIT_OPTIONS = ["", "BT", "CT", "PZ", "KG", "L", "CONF", "SC"] as const;

/**
 * Litraggio da pre-selezionare per una riga "nuovo prodotto" dall'OCR.
 * Se una delle opzioni litraggio del tenant ha lo STESSO volume in ml della bolla,
 * usa quella (rispetta il formato scelto dall'owner, es. "0,7 L" ↔ CL.70 della bolla);
 * altrimenti ricade sull'etichetta canonica ("70cl", "1L"), che il select mostra come
 * opzione extra e che viene salvata come testo libero sul prodotto. Risolve il bug per
 * cui il litraggio restava "— Nessuno —" quando il formato OCR ≠ formato opzioni tenant.
 */
function preselectVolumeLabel(
  ml: number | null | undefined,
  volumes: VolumeLite[]
): string {
  if (ml == null || ml <= 0) return "";
  const match = volumes.find((v) => parseVolumeMl(v.label) === ml);
  return match ? match.label : volumeLabelFromMl(ml);
}

/**
 * Categoria da pre-selezionare per un prodotto nuovo dell'OCR, inferita dal nome
 * via il catalogo bevande. Se il club ha già una categoria con lo stesso nome
 * (case-insensitive) usa quella esatta (evita doppioni di case); altrimenti torna
 * la canonica, che il select mostra come opzione extra e che il server crea da sola.
 */
function preselectCategory(rawName: string, categories: CategoryLite[]): string {
  const inferred = inferBeverageCategory(rawName);
  if (!inferred) return "";
  const existing = categories.find(
    (c) => c.name.toLowerCase() === inferred.toLowerCase()
  );
  return existing ? existing.name : inferred;
}

/** Prezzo centesimi → "9,90 €" per display read-only. */
function formatCentsLabel(cents: number | null | undefined): string {
  if (cents == null) return "";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

type LoadForm = {
  supplierName: string;
  documentRef: string;
  notes: string;
  lines: LineForm[];
};

function emptyNewProduct(): NewProductSubForm {
  return { name: "", category: "", volumeLabel: "" };
}

function newLine(initial?: Partial<LineForm>): LineForm {
  return {
    uid: crypto.randomUUID(),
    kind: "existing",
    productId: initial?.productId ?? "",
    newProduct: initial?.newProduct ?? emptyNewProduct(),
    quantity: initial?.quantity ?? "1",
    packSize: initial?.packSize ?? "",
    unit: initial?.unit ?? "",
    volumeMl: initial?.volumeMl ?? null,
    unitPriceCents: initial?.unitPriceCents ?? null,
  };
}

function emptyLoadForm(firstProductId: string): LoadForm {
  return {
    supplierName: "",
    documentRef: "",
    notes: "",
    lines: [newLine({ productId: firstProductId })],
  };
}

function summarizeItems(items: { name: string; quantity: number }[]): string {
  const MAX_VISIBLE = 3;
  if (items.length === 0) return "—";
  const visible = items.slice(0, MAX_VISIBLE).map((i) => i.name).join(" · ");
  if (items.length > MAX_VISIBLE) {
    return `${visible} · +${items.length - MAX_VISIBLE} altri`;
  }
  return visible;
}

function fullItemsTitle(items: { name: string; quantity: number }[]): string {
  return items.map((i) => i.name).join("\n");
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

const NEW_PRODUCT_SENTINEL = "__NEW__";

export function StockListClient({
  clubSlug,
  canEdit,
  initialLoads,
  products: initialProducts,
  categories,
  volumes,
}: Props) {
  const [loads, setLoads] = useState<LoadListRow[]>(initialLoads);
  // products è in state locale così possiamo aggiornarlo dopo aver creato
  // prodotti inline da "Nuovo carico" senza richiedere un refresh hard della pagina.
  const [products, setProducts] = useState<ProductLite[]>(initialProducts);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<LoadForm>(() => emptyLoadForm(products[0]?.id ?? ""));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  // Eliminazione carico
  const [deleteTarget, setDeleteTarget] = useState<LoadListRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Modale Trasferimento (modalità "free": FROM, prodotto e TO tutti scelti
  // dall'utente). Niente prefill perché qui non c'è una riga selezionata.
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Modale "Prodotti del carico": apre lista completa quando l'utente clicca
  // sulla cella riassuntiva "+N altri" che mostra solo 3 nomi. Fix UX 2026-06-01.
  const [loadDetailModal, setLoadDetailModal] = useState<LoadListRow | null>(null);

  // Stato OCR bolla (dentro modale Nuovo carico)
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  /** TS-2.2: riga ai_requests dell'estrazione che ha pre-compilato il form (audit G-08). */
  const [ocrAiRequestId, setOcrAiRequestId] = useState<string | null>(null);
  const ocrFileInputRef = useRef<HTMLInputElement | null>(null);

  // Step del modale "Nuovo carico":
  //   "choose" = schermata iniziale con due card (OCR / Manuale)
  //   "form"   = form classico (compilato a mano o pre-compilato da OCR)
  const [loadModalStep, setLoadModalStep] = useState<"choose" | "form">("choose");

  // Filtra carichi: testo (fornitore/bolla/autore) + data specifica.
  const filteredLoads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return loads.filter((l) => {
      if (q) {
        const supplier = (l.supplierName ?? "").toLowerCase();
        const doc = (l.documentRef ?? "").toLowerCase();
        const author = (l.creatorDisplayName ?? "").toLowerCase();
        const productsBlob = l.items.map((i) => i.name).join(" ").toLowerCase();
        if (
          !supplier.includes(q) &&
          !doc.includes(q) &&
          !author.includes(q) &&
          !productsBlob.includes(q)
        ) {
          return false;
        }
      }
      if (dateFilter) {
        const loadDate = l.createdAt.slice(0, 10);
        if (loadDate !== dateFilter) return false;
      }
      return true;
    });
  }, [loads, searchQuery, dateFilter]);

  const hasActiveFilter = Boolean(searchQuery.trim() || dateFilter);

  useEffect(() => {
    if (!showModal && !deleteTarget && !loadDetailModal) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowModal(false);
        setDeleteTarget(null);
        setLoadDetailModal(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showModal, deleteTarget, loadDetailModal]);

  const refetch = useCallback(async () => {
    // Ricarica in parallelo carichi + catalogo prodotti. Il catalogo va
    // ricaricato perché un carico può creare nuovi prodotti inline (kind="new")
    // e la dropdown del modale "Nuovo carico" deve mostrarli subito.
    const [loadsRes, productsRes] = await Promise.all([
      fetch(`/api/club/${clubSlug}/stock-loads`, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(`/api/club/${clubSlug}/products`, {
        credentials: "include",
        cache: "no-store",
      }),
    ]);

    const loadsJson = await loadsRes.json().catch(() => null);
    if (loadsRes.ok && loadsJson?.ok && Array.isArray(loadsJson.data)) {
      setLoads(loadsJson.data as LoadListRow[]);
    }

    const productsJson = await productsRes.json().catch(() => null);
    if (productsRes.ok && productsJson?.ok && Array.isArray(productsJson.data)) {
      const mapped: ProductLite[] = (productsJson.data as Array<Record<string, unknown>>).map(
        (p) => ({
          id: String(p.id),
          name: String(p.name),
          category: String(p.category),
          volumeLabel:
            typeof p.volumeLabel === "string" || p.volumeLabel === null
              ? (p.volumeLabel as string | null)
              : null,
          defaultPriceCents:
            typeof p.defaultPriceCents === "number" ? p.defaultPriceCents : 0,
          packSize:
            typeof p.packSize === "number" && p.packSize > 0 ? p.packSize : null,
        })
      );
      setProducts(mapped);
    }
  }, [clubSlug]);

  function openNewLoad() {
    setForm(emptyLoadForm(products[0]?.id ?? ""));
    setFormError(null);
    setOcrError(null);
    setOcrLoading(false);
    setLoadModalStep("choose");
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setFormError(null);
    setOcrError(null);
    setOcrLoading(false);
    setLoadModalStep("choose");
  }

  /** Click sulla card "Carica Manualmente" → form vuoto. */
  function chooseManual() {
    setForm(emptyLoadForm(products[0]?.id ?? ""));
    setFormError(null);
    setOcrError(null);
    setLoadModalStep("form");
  }

  /** Click sulla card "Carica tramite OCR" → apre file picker. */
  function chooseOcr() {
    setOcrError(null);
    ocrFileInputRef.current?.click();
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Optimistic: chiudo subito il modale e rimuovo il carico dalla lista.
    // Nota: lo stock del magazzino centrale tornerà allineato al prossimo refresh
    // della pagina Catalogo/Zone (qui non lo mostriamo, è derivato).
    setDeleteError(null);
    setDeleteTarget(null);
    setLoads((prev) => prev.filter((l) => l.id !== target.id));

    const res = await fetch(`/api/club/${clubSlug}/stock-loads/${target.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      // Rollback: ri-inserisco il carico nello stato originale (per createdAt DESC).
      setLoads((prev) => {
        if (prev.some((l) => l.id === target.id)) return prev;
        return [...prev, target].sort((a, b) =>
          a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
        );
      });
      const msg =
        (typeof json?.error?.message === "string" ? json.error.message : null) ??
        "Errore durante l'eliminazione";
      setDeleteError(msg);
      setDeleteTarget(target);
    }
  }

  function updateLine(uid: string, patch: Partial<LineForm>) {
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l) => (l.uid === uid ? { ...l, ...patch } : l)),
    }));
  }

  function updateNewProduct(uid: string, patch: Partial<NewProductSubForm>) {
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l) =>
        l.uid === uid ? { ...l, newProduct: { ...l.newProduct, ...patch } } : l
      ),
    }));
  }

  function addLine() {
    setForm((f) => ({
      ...f,
      lines: [...f.lines, newLine({ productId: products[0]?.id ?? "" })],
    }));
  }

  function removeLine(uid: string) {
    setForm((f) => ({ ...f, lines: f.lines.filter((l) => l.uid !== uid) }));
  }

  function handleProductSelect(uid: string, value: string) {
    // Qualsiasi cambio manuale azzera matchScore: l'utente ha visto/confermato il
    // dropdown, il badge "Match probabile" non serve più (anche se sceglie lo stesso
    // suggested già pre-selezionato — silenziarlo è il comportamento atteso).
    if (value === NEW_PRODUCT_SENTINEL) {
      // "+ Crea nuovo prodotto": svuoto packSize (sarà definito sul prodotto in
      // creazione, non sulla riga del carico).
      updateLine(uid, { kind: "new", productId: "", matchScore: null, packSize: "" });
    } else {
      // Cambio a un prodotto esistente: precompilo packSize dal catalogo se il
      // prodotto ce l'ha. L'utente può comunque sovrascriverlo per questa bolla.
      const catalogPack = products.find((p) => p.id === value)?.packSize ?? null;
      updateLine(uid, {
        kind: "existing",
        productId: value,
        matchScore: null,
        packSize: catalogPack != null ? String(catalogPack) : "",
      });
    }
  }

  /**
   * Trasforma la risposta OCR (BollaPreview estratta + fuzzy match) in un LoadForm
   * pronto per il modale. Logica per ogni riga estratta:
   *   - match.suggested presente con score ≥ 80 (shouldAutoSelect) → kind="existing"
   *     con productId del suggested, nessun badge (match considerato certo).
   *   - match.suggested presente con score 40-79 → kind="existing" con productId del
   *     suggested e matchScore salvato per mostrare badge "Match probabile · X%".
   *     L'utente vede comunque il prodotto giusto pre-selezionato e può cambiarlo
   *     se sbagliato. Risolve il caso italiano "ERISTOFF LT.1" → "Eristoff · 1L"
   *     dove i tokens diversi abbassano lo score ma il match è giusto.
   *   - nessun suggested (score < 40) → kind="new" col rawName pre-compilato come
   *     nome prodotto. L'utente sceglierà categoria/litraggio prima del save.
   * Quantità: arrotondata a intero (i form attuali accettano solo interi ≥ 1).
   */
  function applyOcrToForm(ocr: OcrResponse) {
    const newLines: LineForm[] = ocr.extracted.lines.map((line, idx) => {
      const match = ocr.matches[idx];
      const qtyInt = Math.max(1, Math.round(line.quantity));
      const baseQty = qtyInt.toString();
      // Pack size: priorità OCR > catalogo prodotto > vuoto.
      // L'OCR vince perché la bolla specifica della singola consegna è autoritativa
      // (es. una promo "X 12" anziché "X 24" standard). Se OCR non ha estratto,
      // ricadiamo sul packSize del prodotto in catalogo.
      const ocrPackSize = line.packSize ?? null;
      const ocrUnit = line.unit ?? "";
      // Volume: priorità al valore strutturato dell'LLM; se manca, lo ricaviamo
      // deterministicamente dal nome ("LT.1"→1000, "CL.70"→700). Doppia rete così
      // il litraggio non sparisce mai quando la descrizione lo contiene.
      const ocrVolumeMl = line.volumeMl ?? parseVolumeMl(line.rawName);
      const ocrPrice = line.unitPriceCents ?? null;
      if (match?.suggested) {
        // packSize: priorità OCR > catalogo (anche dal match, robusto se il prodotto
        // non è nell'array client) > vuoto.
        const catalogPack =
          match.suggested.productPackSize ??
          products.find((p) => p.id === match.suggested!.productId)?.packSize ??
          null;
        const effectivePack = ocrPackSize ?? catalogPack;
        return {
          uid: crypto.randomUUID(),
          kind: "existing",
          productId: match.suggested.productId,
          newProduct: emptyNewProduct(),
          quantity: baseQty,
          packSize: effectivePack != null ? String(effectivePack) : "",
          unit: ocrUnit,
          volumeMl: ocrVolumeMl,
          unitPriceCents: ocrPrice,
          matchScore: match.shouldAutoSelect ? null : match.suggested.score,
        } satisfies LineForm;
      }
      // Nessun match utile → riga in modalità "nuovo prodotto" con nome pre-compilato
      // dal rawName dell'OCR + litraggio derivato dal volume OCR.
      return {
        uid: crypto.randomUUID(),
        kind: "new",
        productId: "",
        newProduct: {
          name: cleanOcrProductName(line.rawName),
          // TS-2.2 (zero-setup): la categoria proposta dal modello vince
          // sull'euristica per nome; l'utente può sempre cambiarla.
          category: line.suggestedCategory ?? preselectCategory(line.rawName, categories),
          volumeLabel: preselectVolumeLabel(ocrVolumeMl, volumes),
        },
        quantity: baseQty,
        packSize: ocrPackSize != null ? String(ocrPackSize) : "",
        unit: ocrUnit,
        volumeMl: ocrVolumeMl,
        unitPriceCents: ocrPrice,
        matchScore: null,
      } satisfies LineForm;
    });

    setForm({
      supplierName: ocr.extracted.supplierName ?? "",
      documentRef: ocr.extracted.documentRef ?? "",
      notes: "",
      lines: newLines.length > 0 ? newLines : [newLine({ productId: products[0]?.id ?? "" })],
    });
    setOcrAiRequestId(ocr.aiRequestId ?? null);
  }

  async function handleOcrFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reset subito l'input così l'utente può ricaricare lo stesso file se necessario.
    e.target.value = "";

    setOcrError(null);
    setOcrLoading(true);
    try {
      const result = await runOcrOnFile({ clubSlug, file });
      if (!result.ok) {
        // OCR fallito → resta sullo step "choose" così l'utente può riprovare o
        // scegliere "Carica manualmente". L'errore è mostrato sotto le card.
        setOcrError(result.message);
        return;
      }
      applyOcrToForm(result.data);
      // Successo → passa al form pre-compilato.
      setLoadModalStep("form");
    } finally {
      setOcrLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (form.lines.length === 0) {
      setFormError("Aggiungi almeno una riga");
      return;
    }

    // Validazione client + costruzione payload
    type LoadMeta = {
      unitReceived: string | null;
      quantityUnits: number;
      packSize: number | null;
      unitPriceCents: number | null;
    };
    const payloadLines: Array<
      | ({ kind: "existing"; productId: string; quantity: number } & LoadMeta)
      | ({
          kind: "new";
          newProduct: {
            name: string;
            category: string;
            volumeLabel: string | null;
            packSize: number | null;
          };
          quantity: number;
        } & LoadMeta)
    > = [];

    for (let i = 0; i < form.lines.length; i++) {
      const line = form.lines[i];
      const lineLabel = `Riga ${i + 1}`;
      const qty = Number.parseInt(line.quantity, 10);
      if (!Number.isFinite(qty) || qty < 1) {
        setFormError(`${lineLabel}: quantità deve essere intero ≥ 1`);
        return;
      }
      // Pack size: vuoto = × 1. Se presente, deve essere intero ≥ 1.
      // Il totale pezzi inviato al server è quantity × packMultiplier
      // (es. 10 CT × 24 lattine/cassa = 240 lattine in magazzino).
      let packMultiplier = 1;
      const packStr = line.packSize.trim();
      if (packStr.length > 0) {
        const p = Number.parseInt(packStr, 10);
        if (!Number.isFinite(p) || p < 1) {
          setFormError(`${lineLabel}: pezzi per cassa deve essere intero ≥ 1 (oppure vuoto)`);
          return;
        }
        packMultiplier = p;
      }
      const totalPieces = qty * packMultiplier;
      if (totalPieces > 1_000_000) {
        // Limite di sanità: qty 10000 × pack 100 = 1M. Errore evita errori di battitura
        // che riempirebbero il magazzino di milioni di pezzi per sbaglio.
        setFormError(`${lineLabel}: totale pezzi (${totalPieces}) supera il limite di sanità`);
        return;
      }
      // Metadati bolla comuni: U.M., quantità in unità-bolla (grezza), pack
      // applicato (solo se >1), prezzo unitario OCR. `quantity` = pezzi singoli.
      const meta = {
        unitReceived: line.unit.trim() || null,
        quantityUnits: qty,
        packSize: packMultiplier > 1 ? packMultiplier : null,
        unitPriceCents: line.unitPriceCents ?? null,
      };
      if (line.kind === "existing") {
        if (!line.productId) {
          setFormError(`${lineLabel}: seleziona un prodotto`);
          return;
        }
        payloadLines.push({ kind: "existing", productId: line.productId, quantity: totalPieces, ...meta });
      } else {
        const np = line.newProduct;
        const name = np.name.trim();
        if (name.length === 0) {
          setFormError(`${lineLabel}: nome del nuovo prodotto obbligatorio`);
          return;
        }
        if (!np.category) {
          setFormError(`${lineLabel}: categoria del nuovo prodotto obbligatoria`);
          return;
        }
        payloadLines.push({
          kind: "new",
          newProduct: {
            name,
            category: np.category,
            volumeLabel: np.volumeLabel.trim() || null,
            // Pack sul prodotto = moltiplicatore CT, così il prossimo carico lo eredita.
            packSize: packMultiplier > 1 ? packMultiplier : null,
          },
          quantity: totalPieces,
          ...meta,
        });
      }
    }

    const payload = {
      supplierName: form.supplierName.trim() || null,
      documentRef: form.documentRef.trim() || null,
      notes: form.notes.trim() || null,
      aiRequestId: ocrAiRequestId,
      lines: payloadLines,
    };

    setSubmitting(true);
    try {
      const res = await fetch(`/api/club/${clubSlug}/stock-loads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          (typeof json?.error?.message === "string" ? json.error.message : null) ??
          "Errore durante il salvataggio del carico";
        setFormError(msg);
        return;
      }
      await refetch();
      setShowModal(false);
      setOcrAiRequestId(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <header className={styles.catalogoHeader}>
        <div className={styles.catalogoActions}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Cerca per fornitore, bolla, prodotto, autore…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Cerca nei carichi"
          />
          <input
            type="date"
            className={styles.dateInput}
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filtra per data"
          />
          {canEdit ? (
            <>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setShowTransferModal(true)}
                title="Sposta pezzi tra zone (o tra zona e magazzino centrale)"
              >
                + Trasferimento
              </button>
              <button
                type="button"
                className={`${styles.btnPrimary} ${styles.btnLg}`}
                onClick={openNewLoad}
              >
                + Nuovo carico
              </button>
            </>
          ) : null}
        </div>
      </header>

      {loads.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Nessun carico registrato.</p>
        </div>
      ) : filteredLoads.length === 0 ? (
        <div className={styles.emptyState}>
          <p>
            {hasActiveFilter
              ? "Nessun carico corrisponde ai filtri attivi."
              : "Nessun carico registrato."}
          </p>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Data</th>
                <th>Fornitore</th>
                <th>N. bolla</th>
                <th>Prodotti</th>
                <th className={styles.tdRight}>Qt. totale</th>
                <th>Caricato da</th>
                {canEdit ? <th aria-label="Azioni" /> : null}
              </tr>
            </thead>
            <tbody>
              {filteredLoads.map((l) => (
                <tr key={l.id}>
                  <td>{formatDate(l.createdAt)}</td>
                  <td>{l.supplierName ?? "—"}</td>
                  <td>{l.documentRef ?? "—"}</td>
                  <td className={styles.loadItemsCell}>
                    <button
                      type="button"
                      onClick={() => setLoadDetailModal(l)}
                      title="Vedi tutti i prodotti del carico"
                      style={{
                        all: "unset",
                        cursor: "pointer",
                        color: "var(--text)",
                        textDecoration: "underline dotted",
                        textDecorationColor: "color-mix(in srgb, var(--accent) 60%, transparent)",
                        textUnderlineOffset: 3,
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.textDecoration = "underline";
                        e.currentTarget.style.textDecorationColor = "var(--accent)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.textDecoration = "underline dotted";
                        e.currentTarget.style.textDecorationColor =
                          "color-mix(in srgb, var(--accent) 60%, transparent)";
                      }}
                    >
                      {summarizeItems(l.items)}
                    </button>
                  </td>
                  <td className={styles.tdRight}>{l.totalQuantity}</td>
                  <td>{l.creatorDisplayName}</td>
                  {canEdit ? (
                    <td className={styles.tdActions}>
                      <button
                        type="button"
                        className={styles.btnGhostDanger}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(l);
                        }}
                      >
                        Elimina
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modale Elimina carico */}
      {deleteTarget ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setDeleteTarget(null)}
          role="presentation"
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label="Conferma eliminazione carico"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>Elimina carico</h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setDeleteTarget(null)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <p>
                Eliminare il carico del <strong>{formatDate(deleteTarget.createdAt)}</strong>
                {deleteTarget.supplierName ? <> ({deleteTarget.supplierName})</> : null}? Le quantità verranno scalate dal magazzino centrale.
              </p>
              {deleteError ? <p className={styles.modalError}>{deleteError}</p> : null}
            </div>
            <div className={styles.modalFoot}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setDeleteTarget(null)}
                disabled={submitting}
              >
                Annulla
              </button>
              <button
                type="button"
                className={styles.btnReject}
                onClick={handleDeleteConfirm}
                disabled={submitting}
                autoFocus
              >
                {submitting ? "Eliminazione…" : "Elimina"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modale Nuovo carico — chiusura SOLO via X in alto a destra.
          Niente onClick={closeModal} sul backdrop: il form contiene dati estratti
          dall'OCR + modifiche dell'utente, perderli per un click accidentale fuori
          dal modale è una pessima UX. */}
      {showModal ? (
        <div className={styles.modalBackdrop} role="presentation">
          <div
            className={`${styles.modal} ${styles.modalLg}`}
            role="dialog"
            aria-modal="true"
            aria-label="Nuovo carico bolla"
          >
            <div className={styles.modalHead}>
              <h2>
                {loadModalStep === "form" ? (
                  <button
                    type="button"
                    className={styles.modalBackBtn}
                    onClick={() => setLoadModalStep("choose")}
                    aria-label="Torna alla scelta"
                  >
                    ←
                  </button>
                ) : null}
                Nuovo carico
              </h2>
              <button type="button" className={styles.modalClose} onClick={closeModal} aria-label="Chiudi">
                ×
              </button>
            </div>

            {/* Input file hidden — sempre montato, usato dalla card OCR e (in futuro) da altri trigger. */}
            <input
              ref={ocrFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
              onChange={handleOcrFileSelect}
              style={{ display: "none" }}
              aria-hidden
            />

            {loadModalStep === "choose" ? (
              /* Step 1 — scelta del metodo di caricamento */
              <div className={styles.modalBody}>
                <div className={styles.loadChoiceGrid}>
                  <button
                    type="button"
                    className={styles.loadChoiceCard}
                    onClick={chooseOcr}
                    disabled={ocrLoading}
                    aria-busy={ocrLoading}
                  >
                    <div className={styles.loadChoiceIcon} aria-hidden>
                      {ocrLoading ? (
                        <span className={styles.btnOcrSpinner} />
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="32" height="32">
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                          <circle cx="12" cy="13" r="3.5" />
                        </svg>
                      )}
                    </div>
                    <div className={styles.loadChoiceTitle}>
                      {ocrLoading ? "Sto leggendo la bolla…" : "Carica tramite OCR"}
                    </div>
                    <div className={styles.loadChoiceDesc}>
                      Carica foto o PDF della bolla. I prodotti vengono riconosciuti automaticamente.
                    </div>
                  </button>

                  <button
                    type="button"
                    className={styles.loadChoiceCard}
                    onClick={chooseManual}
                    disabled={ocrLoading}
                  >
                    <div className={styles.loadChoiceIcon} aria-hidden>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="32" height="32">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                    </div>
                    <div className={styles.loadChoiceTitle}>Carica manualmente</div>
                    <div className={styles.loadChoiceDesc}>
                      Inserisci fornitore, numero bolla e i prodotti uno per uno.
                    </div>
                  </button>
                </div>
                {ocrError ? (
                  <p className={styles.modalError} role="alert" style={{ marginTop: "var(--space-3)" }}>
                    {ocrError}
                  </p>
                ) : null}
              </div>
            ) : (
              /* Step 2 — form classico (compilato a mano o pre-popolato da OCR).
                 className styles.modalForm propaga il vincolo flex di .modal al
                 .modalBody interno: senza questa classe il <form> blocca la catena
                 e .modalBody (overflow-y:auto) non scrolla — scrolla la pagina sotto. */
              <form onSubmit={handleSubmit} className={styles.modalForm}>
              <div className={styles.modalBody}>
                <div className={styles.modalFieldRow}>
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>Fornitore (opzionale)</span>
                    <input
                      type="text"
                      className={styles.modalFieldInput}
                      value={form.supplierName}
                      onChange={(e) => setForm((f) => ({ ...f, supplierName: e.target.value }))}
                      maxLength={120}
                    />
                  </label>
                  <label className={styles.modalField}>
                    <span className={styles.modalFieldLabel}>N. bolla (opzionale)</span>
                    <input
                      type="text"
                      className={styles.modalFieldInput}
                      value={form.documentRef}
                      onChange={(e) => setForm((f) => ({ ...f, documentRef: e.target.value }))}
                      maxLength={60}
                    />
                  </label>
                </div>

                <div className={styles.stockLinesSection}>
                  <div className={styles.stockLinesHeader}>
                    <span className={styles.modalFieldLabel}>Prodotti caricati</span>
                  </div>

                  {form.lines.map((line, idx) => {
                    const isNew = line.kind === "new";
                    return (
                      <div key={line.uid} className={styles.stockLineRow}>
                        <div className={styles.stockLineMain}>
                          <label className={styles.stockLineProduct}>
                            <span className={styles.stockLineLabelRow}>
                              <span className={styles.stockLineLabel}>Prodotto #{idx + 1}</span>
                              {line.matchScore != null ? (
                                <span
                                  className={styles.stockLineMatchBadge}
                                  title="Match OCR sotto la soglia di certezza: controlla che sia il prodotto giusto"
                                >
                                  Match probabile · {line.matchScore}%
                                </span>
                              ) : null}
                            </span>
                            <select
                              className={styles.modalFieldSelect}
                              value={isNew ? NEW_PRODUCT_SENTINEL : line.productId}
                              onChange={(e) => handleProductSelect(line.uid, e.target.value)}
                            >
                              <option value="" disabled>
                                Seleziona prodotto…
                              </option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                  {p.volumeLabel ? ` · ${p.volumeLabel}` : ""}
                                </option>
                              ))}
                              <option value={NEW_PRODUCT_SENTINEL}>+ Crea nuovo prodotto…</option>
                            </select>
                          </label>
                          <label className={styles.stockLineQty}>
                            <span className={styles.stockLineLabel}>Quantità</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              className={styles.modalFieldInput}
                              value={line.quantity}
                              onChange={(e) =>
                                updateLine(line.uid, {
                                  quantity: e.target.value.replace(/[^\d]/g, ""),
                                })
                              }
                              required
                            />
                          </label>
                          <label className={styles.stockLineQty}>
                            <span
                              className={styles.stockLineLabel}
                              title="Unità di misura della bolla: BT bottiglia (prezzo a pezzo), CT cartone (prezzo a collo, moltiplica per i pezzi)."
                            >
                              U.M.
                            </span>
                            <select
                              className={styles.modalFieldSelect}
                              value={line.unit}
                              onChange={(e) => updateLine(line.uid, { unit: e.target.value })}
                            >
                              {UNIT_OPTIONS.map((u) => (
                                <option key={u || "none"} value={u}>
                                  {u || "—"}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className={styles.stockLineQty}>
                            <span
                              className={styles.stockLineLabel}
                              title="Pezzi per cassa/cartone. Vuoto = prodotto singolo."
                            >
                              × Pezzi
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              className={styles.modalFieldInput}
                              placeholder="× 1"
                              value={line.packSize}
                              onChange={(e) =>
                                updateLine(line.uid, {
                                  packSize: e.target.value.replace(/[^\d]/g, ""),
                                })
                              }
                              maxLength={5}
                            />
                          </label>
                          {form.lines.length > 1 ? (
                            <button
                              type="button"
                              className={styles.stockLineRemove}
                              onClick={() => removeLine(line.uid)}
                              aria-label="Rimuovi riga"
                            >
                              ×
                            </button>
                          ) : null}
                          {(() => {
                            // Hint riepilogo: pezzi totali (qty × pack) e prezzo OCR di riferimento.
                            // Mostrato se pack>1 OPPURE U.M.=CT (cartone → chiarisci sempre i pezzi).
                            const qN = Number.parseInt(line.quantity, 10);
                            const pN = Number.parseInt(line.packSize, 10);
                            const hasQ = Number.isFinite(qN) && qN >= 1;
                            const mult = Number.isFinite(pN) && pN > 1 ? pN : 1;
                            const showPieces = hasQ && (mult > 1 || line.unit === "CT");
                            const priceLabel = formatCentsLabel(line.unitPriceCents);
                            const volumeLabel = volumeLabelFromMl(line.volumeMl);
                            if (!showPieces && !priceLabel && !volumeLabel) return null;
                            const parts: React.ReactNode[] = [];
                            if (showPieces) {
                              parts.push(
                                <>
                                  {qN} {line.unit || "×"}{mult > 1 ? ` × ${mult}` : ""} ={" "}
                                  <strong>{qN * mult} pezzi</strong> in magazzino
                                </>
                              );
                            }
                            if (volumeLabel) parts.push(<span>litraggio {volumeLabel}</span>);
                            if (priceLabel) parts.push(<span>prezzo OCR {priceLabel}</span>);
                            return (
                              <div className={styles.stockLineTotalHint}>
                                {parts.map((p, i) => (
                                  <span key={i}>
                                    {i > 0 ? " · " : null}
                                    {p}
                                  </span>
                                ))}
                              </div>
                            );
                          })()}
                        </div>

                        {isNew ? (
                          <div className={styles.stockNewProductCard}>
                            <div className={styles.modalFieldRow}>
                              <label
                                className={styles.modalField}
                                style={{ position: "relative" }}
                              >
                                <span className={styles.modalFieldLabel}>Nome</span>
                                <input
                                  type="text"
                                  className={styles.modalFieldInput}
                                  value={line.newProduct.name}
                                  onChange={(e) =>
                                    updateNewProduct(line.uid, { name: e.target.value })
                                  }
                                  maxLength={120}
                                  required
                                  autoComplete="off"
                                />
                                {(() => {
                                  const q = line.newProduct.name.trim().toLowerCase();
                                  if (q.length < 2) return null;
                                  const matches = products
                                    .filter((p) => p.name.toLowerCase().includes(q))
                                    .slice(0, 6);
                                  if (matches.length === 0) return null;
                                  return (
                                    <div
                                      style={{
                                        position: "absolute",
                                        top: "100%",
                                        left: 0,
                                        right: 0,
                                        marginTop: 4,
                                        zIndex: 10,
                                        background: "var(--bg-elev)",
                                        border: "1px solid var(--line)",
                                        borderRadius: 8,
                                        boxShadow: "0 12px 24px rgba(0,0,0,0.4)",
                                        padding: 4,
                                        maxHeight: 240,
                                        overflowY: "auto",
                                      }}
                                    >
                                      <div
                                        style={{
                                          padding: "6px 10px",
                                          fontSize: 11,
                                          color: "var(--muted)",
                                          letterSpacing: "0.04em",
                                          textTransform: "uppercase",
                                        }}
                                      >
                                        Prodotti già in catalogo
                                      </div>
                                      {matches.map((p) => (
                                        <button
                                          key={p.id}
                                          type="button"
                                          onMouseDown={(e) => e.preventDefault()}
                                          onClick={() => handleProductSelect(line.uid, p.id)}
                                          style={{
                                            all: "unset",
                                            display: "block",
                                            width: "100%",
                                            boxSizing: "border-box",
                                            padding: "8px 10px",
                                            cursor: "pointer",
                                            borderRadius: 6,
                                            color: "var(--text)",
                                            fontSize: 13,
                                          }}
                                          title="Usa questo prodotto invece di crearne uno nuovo"
                                        >
                                          <strong>{p.name}</strong>
                                          {p.volumeLabel ? (
                                            <span style={{ color: "var(--muted)" }}>
                                              {" "}
                                              · {p.volumeLabel}
                                            </span>
                                          ) : null}
                                          <span
                                            style={{
                                              float: "right",
                                              fontSize: 11,
                                              color: "var(--muted)",
                                            }}
                                          >
                                            {p.category}
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  );
                                })()}
                              </label>
                              <label className={styles.modalField}>
                                <span className={styles.modalFieldLabel}>Categoria</span>
                                <select
                                  className={styles.modalFieldSelect}
                                  value={line.newProduct.category}
                                  onChange={(e) =>
                                    updateNewProduct(line.uid, { category: e.target.value })
                                  }
                                  required
                                >
                                  <option value="" disabled>
                                    Seleziona…
                                  </option>
                                  {line.newProduct.category &&
                                  !categories.some(
                                    (c) => c.name === line.newProduct.category
                                  ) ? (
                                    <option value={line.newProduct.category}>
                                      {line.newProduct.category} (nuova)
                                    </option>
                                  ) : null}
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.name}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                            <label className={styles.modalField}>
                              <span className={styles.modalFieldLabel}>Litraggio</span>
                              <select
                                className={styles.modalFieldSelect}
                                value={line.newProduct.volumeLabel}
                                onChange={(e) =>
                                  updateNewProduct(line.uid, { volumeLabel: e.target.value })
                                }
                              >
                                <option value="">— Nessuno —</option>
                                {line.newProduct.volumeLabel &&
                                !volumes.some(
                                  (v) => v.label === line.newProduct.volumeLabel
                                ) ? (
                                  <option value={line.newProduct.volumeLabel}>
                                    {line.newProduct.volumeLabel}
                                  </option>
                                ) : null}
                                {volumes.map((v) => (
                                  <option key={v.id} value={v.label}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}

                  <button type="button" className={styles.btnSecondary} onClick={addLine}>
                    + Aggiungi riga
                  </button>
                </div>

                <label className={styles.modalField}>
                  <span className={styles.modalFieldLabel}>Note (opzionale)</span>
                  <textarea
                    className={styles.modalFieldTextarea}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    maxLength={1000}
                    rows={2}
                  />
                </label>

                {formError ? <p className={styles.modalError}>{formError}</p> : null}
              </div>
              <div className={styles.modalFoot}>
                <button type="button" className={styles.btnSecondary} onClick={closeModal} disabled={submitting}>
                  Annulla
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                  {submitting ? "Salvataggio…" : "Salva carico"}
                </button>
              </div>
            </form>
            )}
          </div>
        </div>
      ) : null}

      {/* Modale "Prodotti del carico": apre tabella completa con tutte le righe. */}
      {loadDetailModal ? (
        <div
          className={styles.modalBackdrop}
          onClick={() => setLoadDetailModal(null)}
          role="presentation"
        >
          <div
            className={`${styles.modal} ${styles.modalLg}`}
            role="dialog"
            aria-modal="true"
            aria-label="Prodotti del carico"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHead}>
              <h2>
                Prodotti del carico
                {loadDetailModal.supplierName ? ` — ${loadDetailModal.supplierName}` : ""}
                {loadDetailModal.documentRef ? ` · bolla ${loadDetailModal.documentRef}` : ""}
              </h2>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setLoadDetailModal(null)}
                aria-label="Chiudi"
              >
                ×
              </button>
            </div>
            <div className={styles.modalBody}>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>
                {loadDetailModal.items.length} prodott
                {loadDetailModal.items.length === 1 ? "o" : "i"} caricat
                {loadDetailModal.items.length === 1 ? "o" : "i"} il{" "}
                {formatDate(loadDetailModal.createdAt)} — totale{" "}
                <strong>{loadDetailModal.totalQuantity} pezzi</strong>.
              </p>
              <div className={styles.tableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>Prodotto</th>
                      <th className={styles.tdRight}>Pezzi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadDetailModal.items.map((it, idx) => (
                      <tr key={`${loadDetailModal.id}-${idx}`}>
                        <td>{it.name}</td>
                        <td className={styles.tdRight}>{it.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className={styles.modalFoot}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setLoadDetailModal(null)}
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modale Trasferimento generico (modalità free). */}
      <StockTransferModal
        open={showTransferModal}
        clubSlug={clubSlug}
        onClose={() => setShowTransferModal(false)}
      />
    </section>
  );
}
