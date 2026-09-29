/**
 * TS-2.2 — Task `inventory.ddt_extract`: estrazione dati da bolle DDT (F4).
 *
 * Prompt v2: al v1 calibrato sui DDT italiani si aggiunge la CATEGORIA
 * SUGGERITA per riga (tassonomia fissa da locale notturno) — è il pezzo
 * "zero-setup": il carico propone da solo prodotto, categoria, litraggio e
 * pack, l'utente conferma una schermata (G-08: requiresHumanApproval).
 *
 * Qui vivono anche schema e tipi: bolla-ocr.service li ri-esporta per i
 * consumatori esistenti (client OCR, fuzzy match) senza cicli di import.
 */
// zod/v4: richiesto da zodOutputFormat dell'SDK (structured outputs) — il
// resto del repo resta su zod classic; qui serve la toJSONSchema nativa v4.
import { z } from "zod/v4";
import { registerAiTask } from "../task-registry";

export const DDT_EXTRACT_TASK_KEY = "inventory.ddt_extract";

/** Tassonomia fissa per la categoria suggerita (deve combaciare col prompt). */
export const SUGGESTED_CATEGORIES = [
  "Vodka",
  "Gin",
  "Rum",
  "Whisky",
  "Tequila",
  "Liquori e Amari",
  "Champagne e Bollicine",
  "Vino",
  "Birra",
  "Soft e Mixer",
  "Food",
  "Altro",
] as const;

const BollaLineSchema = z.object({
  rawName: z.string().trim().min(1).max(300),
  quantity: z.number().positive().max(10000),
  unit: z
    .enum(["BT", "CT", "KG", "L", "PZ", "CONF", "SC"])
    .nullable()
    .optional()
    .default(null),
  /** Pezzi per cassa/cartone se esplicitato nella riga ("X 24", "DA 6"); null altrimenti. */
  packSize: z.number().int().positive().max(10000).nullable().optional().default(null),
  /** Volume della SINGOLA unità in ml ("CL.70"→700, "LT.1"→1000); null se assente dal nome. */
  volumeMl: z.number().int().positive().max(100000).nullable().optional().default(null),
  /** Prezzo unitario in centesimi (per unità U.M.); null se non leggibile. */
  unitPriceCents: z.number().int().nonnegative().max(100000000).nullable().optional().default(null),
  /** Importo totale riga in centesimi (cross-check ≈ unitPriceCents × quantity). */
  lineTotalCents: z.number().int().nonnegative().max(1000000000).nullable().optional().default(null),
  /**
   * TS-2.2 — Categoria suggerita dalla tassonomia fissa. Pre-seleziona la
   * categoria del "+ Crea nuovo prodotto" (il server la crea se manca);
   * l'utente può sempre cambiarla prima di confermare.
   */
  suggestedCategory: z.enum(SUGGESTED_CATEGORIES).nullable().optional().default(null),
  notes: z.string().trim().max(300).nullable().optional().default(null),
});

export const BollaPreviewSchema = z.object({
  supplierName: z.string().trim().max(200).nullable().optional().default(null),
  documentRef: z.string().trim().max(60).nullable().optional().default(null),
  documentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Formato data atteso: YYYY-MM-DD")
    .nullable()
    .optional()
    .default(null),
  lines: z.array(BollaLineSchema).max(200),
  confidence: z.enum(["high", "medium", "low"]),
});

export type BollaLine = z.infer<typeof BollaLineSchema>;
export type BollaPreview = z.infer<typeof BollaPreviewSchema>;

const SYSTEM_PROMPT = `Sei un assistente specializzato nell'estrazione di dati da bolle di consegna italiane (DDT — Documento Di Trasporto) per forniture di bar, ristoranti e locali notturni.

Ricevi un'immagine di una bolla (può contenere più pagine impilate verticalmente) e devi restituire SOLO un JSON valido (niente testo prima o dopo, niente markdown code fences) in questo formato esatto:

{
  "supplierName": "<ragione sociale del fornitore o null se non riconoscibile>",
  "documentRef": "<numero documento/bolla come riportato (es. 'DDT 12345/2026' o '12345/A') o null>",
  "documentDate": "<data in formato YYYY-MM-DD o null se non riconoscibile>",
  "lines": [
    {
      "rawName": "<descrizione esatta del prodotto come scritta sulla bolla>",
      "quantity": <numero unità della colonna Q.tà: intero o decimale, mai stringa>,
      "unit": "<BT|CT|KG|L|PZ|CONF|SC oppure null se non chiaramente indicato>",
      "packSize": <intero positivo se la descrizione esplicita pezzi/cassa, altrimenti null>,
      "volumeMl": <volume della SINGOLA unità in millilitri o null>,
      "unitPriceCents": <prezzo unitario in centesimi o null>,
      "lineTotalCents": <importo totale riga in centesimi o null>,
      "suggestedCategory": "<una della tassonomia qui sotto o null>",
      "notes": "<eventuale lotto/scadenza/note dalla riga o null>"
    }
  ],
  "confidence": "<high|medium|low — autovalutazione: high se hai estratto tutto con certezza, medium se ci sono righe ambigue, low se la bolla è quasi illeggibile o non sembra un DDT>"
}

Regole importanti:
- "rawName" deve essere il testo della DESCRIZIONE COSÌ COM'È sulla bolla, senza riformattazioni, senza tradurre, senza espandere abbreviazioni (es. "GREYGOOSE VODKA 70CL" resta "GREYGOOSE VODKA 70CL").
- "quantity" è il numero nella colonna "Q.tà" / "Quantità" / "Q.TA'". È il numero di UNITÀ DELLA COLONNA U.M. (NON moltiplicare mai per il contenuto del cartone). Es: "30 BT" → quantity=30; "10 CT" → quantity=10.
- "unit" è il valore ESATTO della colonna "U.M." (Unità di Misura), spesso una colonna separata accanto alla quantità. Mappa: BT (bottiglie), CT (cassa/cartone/collo), KG (peso), L o LT (litri), PZ (pezzi singoli), CONF (confezione), SC (scatola). Se la colonna U.M. esiste, USALA; non dedurre dal nome. Se assente o diversa, null.
  IMPORTANTE: BT = prezzo per bottiglia, CT = prezzo per cartone. Questa distinzione è centrale.
- "packSize" è quante unità singole (bottiglie/lattine) ci sono in UN cartone/collo, SOLO se la descrizione lo esplicita:
    "X 24" / "X24" / "x 24"        → packSize=24
    "DA 6" / "DA6" / "da 12"       → packSize=6, 12
    "PER 12" / "CONF. 6" / "CT 24" → packSize=12, 6, 24
  Regola: se unit="CT" ma il pack NON è scritto, lascia packSize=null (lo completerà il catalogo/utente). Se unit="BT"/"PZ", packSize=null (è già il singolo). NON inventare: meglio null che sbagliato.
- "volumeMl" è il volume della SINGOLA unità in millilitri, parsato dal nome:
    "LT.1" / "LT 1" / "1L" / "1 LT"  → 1000
    "CL.70" / "70CL" / "70 CL"       → 700      (1 CL = 10 ml)
    "CL.25" / "25CL"                 → 250
    "CL.100" / "100CL"               → 1000
    "CL.33" / "33CL"                 → 330
    "750ML" / "ML 750"               → 750
  Conversione OBBLIGATORIA: 1 CL = 10 ml (centilitri), 1 LT/L = 1000 ml (litri), 1 ML = 1 ml.
  Quindi "LT.1" = 1 litro = 1000 ml; "CL.70" = 70 centilitri = 0,7 litri = 700 ml.
  Se la descrizione contiene un token di volume (LT/L/CL/ML, in qualunque ordine), volumeMl
  NON deve MAI essere null: calcolalo. Restituisci null SOLO se non c'è alcun volume nel nome.
- "unitPriceCents" è il PREZZO unitario (colonna "PREZZO" / "Prezzo unit."), in centesimi interi gestendo la virgola decimale italiana: "9,90"→990, "25,55"→2555, "30,90"→3090. È il prezzo per unità della colonna U.M. (per bottiglia se BT, per cartone se CT). Null se non leggibile.
- "lineTotalCents" è l'IMPORTO totale della riga (colonna "IMPORTO" / "Totale"), in centesimi: "297,00"→29700, "255,50"→25550. Null se non leggibile. Deve valere circa unitPriceCents × quantity.
  Esempi completi (bolla reale):
    "ERISTOFF LT.1"                         → quantity=30, unit="BT", packSize=null, volumeMl=1000, unitPriceCents=990, lineTotalCents=29700, suggestedCategory="Vodka"
    "RED BULL ENERGY DRINK CL.25 X 24 LATTINA" → quantity=10, unit="CT", packSize=24, volumeMl=250, unitPriceCents=2555, lineTotalCents=25550, suggestedCategory="Soft e Mixer"
    "VODKA GREY GOOSE CL.70"                → quantity=6,  unit="BT", packSize=null, volumeMl=700, unitPriceCents=3090, lineTotalCents=18540, suggestedCategory="Vodka"
    "MIXER SWEET & SOUR CL.100"             → quantity=6,  unit="BT", packSize=null, volumeMl=1000, unitPriceCents=485, lineTotalCents=2910, suggestedCategory="Soft e Mixer"
- "suggestedCategory" è la categoria merceologica del prodotto, scelta ESCLUSIVAMENTE da questa tassonomia:
    Vodka | Gin | Rum | Whisky | Tequila | Liquori e Amari | Champagne e Bollicine | Vino | Birra | Soft e Mixer | Food | Altro
  Linee guida: aperitivi/bitter/amari/vermouth/triple sec/curaçao/creme → "Liquori e Amari"; prosecco/spumanti/champagne → "Champagne e Bollicine"; energy drink/succhi/toniche/mixer analcolici → "Soft e Mixer"; alimenti → "Food". Se non sei sicuro usa "Altro", MAI inventare categorie fuori lista.
- IGNORA: righe che NON sono prodotti (note tipo "*consegna entro giovedì", "*avvisare ...", recapiti), totali generali, subtotali, sconti, IVA, condizioni di pagamento, dati anagrafici cliente, indirizzi, firme, dati vettore. Su bolle multipagina l'intestazione e i totali si ripetono: estraili UNA volta sola e non duplicare le righe.
- ESTRAI: solo le righe della tabella prodotti (quelle con codice/descrizione/quantità).
- Se l'immagine non è una bolla DDT o è completamente illeggibile, ritorna lines: [] con confidence: "low" e gli altri campi null.
- Niente testo libero, niente preamboli, niente spiegazioni. SOLO JSON.`;

export const DDT_MAX_IMAGE_BYTES = 5 * 1024 * 1024; // limite Claude Vision

registerAiTask({
  key: DDT_EXTRACT_TASK_KEY,
  module: "club",
  promptVersion: 2,
  systemPrompt: SYSTEM_PROMPT,
  // Una bolla contiene dati del fornitore (P.IVA, IBAN, recapiti): confidential.
  defaultSensitivity: "confidential",
  input: { kind: "image", maxImageBytes: DDT_MAX_IMAGE_BYTES },
  // ~200 righe ammesse dallo schema × ~70 token JSON a riga + intestazione.
  maxOutputTokens: 16000,
  timeoutMs: 60_000,
  modelChain: ["vision.extract.standard", "vision.extract.economy"],
  requiresHumanApproval: true,
});
