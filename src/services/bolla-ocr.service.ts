import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

/**
 * Service di estrazione dati da bolle DDT italiane usando Claude Vision.
 *
 * Modello: claude-sonnet-4-6 (multimodale, ottimo su tabelle di documenti italiani).
 *
 * Pattern d'uso:
 *   import { extractBollaFromImage, BOLLA_OCR_ERROR_CODES } from "@/services/bolla-ocr.service";
 *   const result = await extractBollaFromImage({ buffer, mimeType });
 *   if (result.ok) { ... result.data è BollaPreview ben validato ... }
 *
 * NOTA: il prompt è calibrato per DDT italiani standard (tabella prodotti +
 * fornitore + numero bolla). Calibrazioni successive arriveranno dopo aver
 * processato bolle reali (vedi Step 15-quater nella roadmap).
 */

// --- Error codes ---

export const BOLLA_OCR_ERROR_CODES = {
  CONFIG_MISSING: "CONFIG_MISSING",      // ANTHROPIC_API_KEY non configurata
  IMAGE_INVALID: "IMAGE_INVALID",         // formato immagine non supportato
  IMAGE_TOO_LARGE: "IMAGE_TOO_LARGE",     // > 5MB (limit Claude Vision API)
  EXTRACTION_FAILED: "EXTRACTION_FAILED", // Claude non ha potuto estrarre struttura
  OUTPUT_INVALID: "OUTPUT_INVALID",       // risposta Claude non valida lo schema
  API_ERROR: "API_ERROR",                 // errore Anthropic (timeout, rate limit, etc)
} as const;

export type BollaOcrErrorCode =
  (typeof BOLLA_OCR_ERROR_CODES)[keyof typeof BOLLA_OCR_ERROR_CODES];

export function getHttpStatusForBollaOcrErrorCode(code: BollaOcrErrorCode): number {
  switch (code) {
    case BOLLA_OCR_ERROR_CODES.CONFIG_MISSING:
      return 503; // service unavailable
    case BOLLA_OCR_ERROR_CODES.IMAGE_INVALID:
    case BOLLA_OCR_ERROR_CODES.IMAGE_TOO_LARGE:
      return 400;
    case BOLLA_OCR_ERROR_CODES.EXTRACTION_FAILED:
    case BOLLA_OCR_ERROR_CODES.OUTPUT_INVALID:
      return 422; // unprocessable entity (bolla illeggibile)
    case BOLLA_OCR_ERROR_CODES.API_ERROR:
      return 502; // bad gateway (Anthropic upstream)
    default:
      return 500;
  }
}

// --- Schema output ---

/**
 * Schema di una riga di bolla così come estratta dall'OCR (PRIMA del mapping a
 * prodotti del catalogo). `rawName` è la descrizione esatta sulla bolla, da
 * usare poi per fuzzy match contro `products` del tenant.
 */
const BollaLineSchema = z.object({
  rawName: z.string().trim().min(1).max(300),
  quantity: z.number().positive().max(10000),
  unit: z
    .enum(["BT", "CT", "KG", "L", "PZ", "CONF", "SC"])
    .nullable()
    .optional()
    .default(null),
  /**
   * Pezzi per cassa/cartone se la riga lo specifica esplicitamente (es. "X 24",
   * "DA 6", "x12"). Null se la riga non lo dice. Usato dal client per calcolare
   * il totale pezzi quando il prodotto in catalogo non ha già un packSize di
   * default. Esempio: "RED BULL CL.25 X 24 LAT" qty=10 unit=CT packSize=24 → 240.
   */
  packSize: z.number().int().positive().max(10000).nullable().optional().default(null),
  /**
   * Volume della SINGOLA unità normalizzato in millilitri, parsato dal nome:
   * "LT.1"→1000, "CL.70"→700, "CL.25"→250, "CL.100"→1000, "33CL"→330, "75CL"→750.
   * Null se la riga non indica un volume. Serve a popolare il litraggio del
   * prodotto e a stabilizzare il match (CL.70 ↔ 0,7L).
   */
  volumeMl: z.number().int().positive().max(100000).nullable().optional().default(null),
  /**
   * Prezzo UNITARIO in centesimi (per unità della colonna U.M.: per bottiglia se
   * BT, per cartone se CT). Es. "9,90"→990. Null se non leggibile.
   */
  unitPriceCents: z.number().int().nonnegative().max(100000000).nullable().optional().default(null),
  /**
   * Importo TOTALE della riga in centesimi (colonna IMPORTO). Es. "297,00"→29700.
   * Usato come cross-check: dovrebbe valere ~ unitPriceCents × quantity. Null se
   * non leggibile.
   */
  lineTotalCents: z.number().int().nonnegative().max(1000000000).nullable().optional().default(null),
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

// --- Prompt ---

const SYSTEM_PROMPT = `Sei un assistente specializzato nell'estrazione di dati da bolle di consegna italiane (DDT — Documento Di Trasporto) per forniture di bar, ristoranti e locali notturni.

Ricevi un'immagine di una bolla e devi restituire SOLO un JSON valido (niente testo prima o dopo, niente markdown code fences) in questo formato esatto:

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
    "ERISTOFF LT.1"                         → quantity=30, unit="BT", packSize=null, volumeMl=1000, unitPriceCents=990, lineTotalCents=29700
    "RED BULL ENERGY DRINK CL.25 X 24 LATTINA" → quantity=10, unit="CT", packSize=24, volumeMl=250, unitPriceCents=2555, lineTotalCents=25550
    "VODKA GREY GOOSE CL.70"                → quantity=6,  unit="BT", packSize=null, volumeMl=700, unitPriceCents=3090, lineTotalCents=18540
    "MIXER SWEET & SOUR CL.100"             → quantity=6,  unit="BT", packSize=null, volumeMl=1000, unitPriceCents=485, lineTotalCents=2910
- IGNORA: righe che NON sono prodotti (note tipo "*consegna entro giovedì", "*avvisare ...", recapiti), totali generali, subtotali, sconti, IVA, condizioni di pagamento, dati anagrafici cliente, indirizzi, firme, dati vettore.
- ESTRAI: solo le righe della tabella prodotti (quelle con codice/descrizione/quantità).
- Se l'immagine non è una bolla DDT o è completamente illeggibile, ritorna lines: [] con confidence: "low" e gli altri campi null.
- Niente testo libero, niente preamboli, niente spiegazioni. SOLO JSON.`;

const USER_PROMPT =
  "Estrai i dati strutturati da questa bolla DDT. Rispondi con solo JSON valido secondo lo schema fornito nelle istruzioni di sistema.";

// --- Anthropic client (lazy singleton) ---

let anthropicClient: Anthropic | null = null;

function getAnthropicClient(): Anthropic | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  if (anthropicClient === null) {
    anthropicClient = new Anthropic({ apiKey });
  }
  return anthropicClient;
}

// --- MIME types accettati ---

const ACCEPTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB hard limit (Claude Vision API)

// --- API ---

export type ExtractResult =
  | { ok: true; data: BollaPreview }
  | { ok: false; code: BollaOcrErrorCode; message: string; details?: unknown };

/**
 * Estrae dati strutturati da una bolla DDT a partire da un'immagine.
 *
 * Input:
 *   - buffer: Buffer dell'immagine
 *   - mimeType: MIME type dell'immagine (deve essere uno tra image/jpeg, image/png,
 *     image/webp, image/gif). Per i PDF, il caller deve prima renderizzare la
 *     prima pagina a PNG (vedi route handler).
 *
 * Output: Result con BollaPreview validato (Zod) o error code strutturato.
 *
 * Costo tipico: ~€0.005-0.02 per chiamata (Sonnet 4.6, immagine ~1500 token + prompt + output JSON ~400 token).
 */
export async function extractBollaFromImage(args: {
  buffer: Buffer;
  mimeType: string;
}): Promise<ExtractResult> {
  // 1. Validazione input
  if (!ACCEPTED_MIME_TYPES.has(args.mimeType)) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.IMAGE_INVALID,
      message: `Formato immagine non supportato (${args.mimeType}). Usa JPG, PNG, WebP o PDF.`,
    };
  }
  if (args.buffer.byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.IMAGE_TOO_LARGE,
      message: `Immagine troppo grande (max ${MAX_IMAGE_BYTES / (1024 * 1024)}MB).`,
    };
  }

  // 2. Client Anthropic configurato?
  const client = getAnthropicClient();
  if (!client) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.CONFIG_MISSING,
      message:
        "Servizio OCR non configurato. Aggiungi ANTHROPIC_API_KEY in .env.local.",
    };
  }

  // 3. Chiamata Claude Vision
  let raw: string;
  try {
    const response = await client.messages.create({
      // Modello: Sonnet 4.6 — bilanciamento qualità/costo ottimo per OCR DDT.
      // Per scendere di costo (~5x) si può passare a "claude-haiku-4-5-20251001".
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: args.mimeType as
                  | "image/jpeg"
                  | "image/png"
                  | "image/webp"
                  | "image/gif",
                data: args.buffer.toString("base64"),
              },
            },
            { type: "text", text: USER_PROMPT },
          ],
        },
      ],
    });

    // Concateniamo eventuali blocchi text multipli (Claude di solito ritorna un blocco solo).
    raw = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
  } catch (err: unknown) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.API_ERROR,
      message:
        err instanceof Error ? err.message : "Errore comunicazione con Anthropic",
      details: err,
    };
  }

  // 4. Parsing JSON con tolleranza per code fences (Claude qualche volta li mette)
  const cleaned = stripJsonCodeFences(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.OUTPUT_INVALID,
      message: "Claude non ha restituito JSON valido",
      details: { raw },
    };
  }

  // 5. Validazione Zod
  const result = BollaPreviewSchema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.OUTPUT_INVALID,
      message: "JSON estratto non rispetta lo schema atteso",
      details: { issues: result.error.issues, raw: parsed },
    };
  }

  // 6. Caso speciale: nessuna riga estratta = bolla illeggibile / non DDT.
  if (result.data.lines.length === 0) {
    return {
      ok: false,
      code: BOLLA_OCR_ERROR_CODES.EXTRACTION_FAILED,
      message:
        "Nessuna riga prodotto riconosciuta. La foto è leggibile? È una bolla DDT?",
      details: { confidence: result.data.confidence },
    };
  }

  return { ok: true, data: result.data };
}

// --- Helpers ---

/**
 * Rimuove ```json ... ``` o ``` ... ``` wrapper attorno al JSON se Claude li
 * include nonostante l'istruzione di non farlo.
 */
function stripJsonCodeFences(text: string): string {
  const trimmed = text.trim();
  // ```json ... ```
  const jsonFence = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i;
  const match = trimmed.match(jsonFence);
  if (match) return match[1].trim();
  return trimmed;
}
