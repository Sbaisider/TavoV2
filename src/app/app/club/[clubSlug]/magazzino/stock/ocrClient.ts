/**
 * Client-side helper per il flow OCR bolla:
 *   1. Se il file è un PDF → render fino a 5 pagine impilate in un PNG unico
 *      via pdfjs-dist (lazy import)
 *   2. Ridimensiona al lato lungo di ~1568px (TS-2.2: meno token, meno costi)
 *   3. POST multipart al backend /api/club/[slug]/stock-loads/ocr
 *   4. Ritorna `{ extracted, matches, aiRequestId }` o un errore strutturato
 *
 * pdfjs-dist è importato dinamicamente in modo da non gonfiare il bundle iniziale
 * della pagina Magazzino — viene scaricato solo quando l'utente carica un PDF.
 */

import type { BollaPreview } from "@/services/bolla-ocr.service";
import type { LineMatchResult } from "@/services/bolla-product-match.service";

export type OcrResponse = {
  extracted: BollaPreview;
  matches: LineMatchResult[];
  /** TS-2.2: riga di ai_requests, da rimandare al POST stock-loads (audit G-08). */
  aiRequestId?: string;
};

export type OcrFailure = { ok: false; code: string; message: string };
export type OcrSuccess = { ok: true; data: OcrResponse };
export type OcrResult = OcrSuccess | OcrFailure;

const PDF_RENDER_SCALE = 2.0; // 2× DPI → bilancio leggibilità/dimensione
/** TS-2.2: massimo pagine PDF elaborate (impilate verticalmente in un PNG). */
const PDF_MAX_PAGES = 5;
/**
 * TS-2.2: lato lungo target dell'immagine inviata. ~1568px è il punto oltre il
 * quale Claude Vision ridimensiona comunque: mandare di più è solo costo.
 */
const TARGET_LONG_SIDE = 1568;

/**
 * Esegue OCR su un file scelto dall'utente.
 * Converte PDF→PNG client-side (multipagina), ridimensiona, poi POSTa al backend.
 */
export async function runOcrOnFile(args: {
  clubSlug: string;
  file: File;
}): Promise<OcrResult> {
  let uploadFile: File = args.file;

  try {
    if (args.file.type === "application/pdf") {
      uploadFile = await renderPdfPagesToImage(args.file);
    } else if (args.file.type.startsWith("image/")) {
      uploadFile = await resizeImageFile(args.file);
    }
  } catch (err) {
    return {
      ok: false,
      code: "PDF_RENDER_FAILED",
      message:
        err instanceof Error
          ? `Errore conversione file: ${err.message}`
          : "Errore conversione file",
    };
  }

  const formData = new FormData();
  formData.append("file", uploadFile);

  let res: Response;
  try {
    res = await fetch(`/api/club/${args.clubSlug}/stock-loads/ocr`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
  } catch (err) {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      message: err instanceof Error ? err.message : "Errore di rete",
    };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return {
      ok: false,
      code: typeof json?.error?.code === "string" ? json.error.code : "UNKNOWN",
      message:
        typeof json?.error?.message === "string"
          ? json.error.message
          : `Errore HTTP ${res.status}`,
    };
  }

  return { ok: true, data: json.data as OcrResponse };
}

function canvasToPngFile(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b
          ? resolve(new File([b], name, { type: "image/png" }))
          : reject(new Error("toBlob fallito")),
      "image/png"
    )
  );
}

/** Scala un canvas così che il lato lungo sia al massimo TARGET_LONG_SIDE. */
function scaleFactorFor(width: number, height: number): number {
  const longSide = Math.max(width, height);
  return longSide > TARGET_LONG_SIDE ? TARGET_LONG_SIDE / longSide : 1;
}

/**
 * Renderizza fino a PDF_MAX_PAGES pagine del PDF impilate verticalmente in un
 * unico PNG con larghezza massima TARGET_LONG_SIDE (il prompt del task sa che
 * l'immagine può contenere più pagine).
 */
async function renderPdfPagesToImage(pdfFile: File): Promise<File> {
  const arrayBuffer = await pdfFile.arrayBuffer();

  // Dynamic import del legacy build (compatibile con Webpack/Turbopack senza setup worker complesso).
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

  // Worker via CDN cloudflare, allineato alla versione installata. Pattern stabile in
  // Next.js 15 senza richiedere config Webpack/Turbopack specifica del bundler.
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pageCount = Math.min(pdf.numPages, PDF_MAX_PAGES);

  // 1. Render di ogni pagina sul proprio canvas.
  const pageCanvases: HTMLCanvasElement[] = [];
  for (let i = 1; i <= pageCount; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Impossibile creare canvas 2D");
    await page.render({ canvasContext: ctx, viewport }).promise;
    pageCanvases.push(canvas);
  }

  // 2. Impila verticalmente, scalando ogni pagina alla larghezza target.
  const targetWidth = Math.min(
    TARGET_LONG_SIDE,
    Math.max(...pageCanvases.map((c) => c.width))
  );
  const scaledHeights = pageCanvases.map(
    (c) => Math.round((c.height * targetWidth) / c.width)
  );
  const totalHeight = scaledHeights.reduce((s, h) => s + h, 0);

  const stacked = document.createElement("canvas");
  stacked.width = targetWidth;
  stacked.height = totalHeight;
  const sctx = stacked.getContext("2d");
  if (!sctx) throw new Error("Impossibile creare canvas 2D");
  sctx.fillStyle = "#ffffff";
  sctx.fillRect(0, 0, stacked.width, stacked.height);

  let y = 0;
  pageCanvases.forEach((c, i) => {
    sctx.drawImage(c, 0, y, targetWidth, scaledHeights[i]);
    y += scaledHeights[i];
  });

  return canvasToPngFile(stacked, pdfFile.name.replace(/\.pdf$/i, "") + ".png");
}

/** Ridimensiona una foto/scan al lato lungo target (le foto da telefono sono 3-4×). */
async function resizeImageFile(imageFile: File): Promise<File> {
  const bitmap = await createImageBitmap(imageFile);
  try {
    const scale = scaleFactorFor(bitmap.width, bitmap.height);
    if (scale >= 1) return imageFile; // già abbastanza piccola: non ricomprimere

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Impossibile creare canvas 2D");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvasToPngFile(
      canvas,
      imageFile.name.replace(/\.[a-z0-9]+$/i, "") + ".png"
    );
  } finally {
    bitmap.close();
  }
}
