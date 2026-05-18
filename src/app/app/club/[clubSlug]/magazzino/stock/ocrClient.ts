/**
 * Client-side helper per il flow OCR bolla:
 *   1. Se il file è un PDF → render prima pagina a PNG via pdfjs-dist (lazy import)
 *   2. POST multipart al backend /api/club/[slug]/stock-loads/ocr
 *   3. Ritorna `{ extracted, matches }` o un errore strutturato
 *
 * pdfjs-dist è importato dinamicamente in modo da non gonfiare il bundle iniziale
 * della pagina Magazzino — viene scaricato solo quando l'utente carica un PDF.
 */

import type { BollaPreview } from "@/services/bolla-ocr.service";
import type { LineMatchResult } from "@/services/bolla-product-match.service";

export type OcrResponse = {
  extracted: BollaPreview;
  matches: LineMatchResult[];
};

export type OcrFailure = { ok: false; code: string; message: string };
export type OcrSuccess = { ok: true; data: OcrResponse };
export type OcrResult = OcrSuccess | OcrFailure;

const PDF_RENDER_SCALE = 2.0; // 2× DPI → bilancio leggibilità/dimensione (≈ 1500-2000px)

/**
 * Esegue OCR su un file scelto dall'utente.
 * Converte PDF→PNG client-side, poi POSTa al backend.
 */
export async function runOcrOnFile(args: {
  clubSlug: string;
  file: File;
}): Promise<OcrResult> {
  let uploadFile: File = args.file;

  // PDF → render prima pagina come PNG
  if (args.file.type === "application/pdf") {
    try {
      uploadFile = await renderPdfFirstPageToImage(args.file);
    } catch (err) {
      return {
        ok: false,
        code: "PDF_RENDER_FAILED",
        message:
          err instanceof Error
            ? `Errore conversione PDF: ${err.message}`
            : "Errore conversione PDF",
      };
    }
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

/**
 * Renderizza la prima pagina di un PDF in un File PNG.
 * pdfjs-dist viene importato dinamicamente per evitare di gonfiare il bundle.
 */
async function renderPdfFirstPageToImage(pdfFile: File): Promise<File> {
  const arrayBuffer = await pdfFile.arrayBuffer();

  // Dynamic import del legacy build (compatibile con Webpack/Turbopack senza setup worker complesso).
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

  // Worker via CDN cloudflare, allineato alla versione installata. Pattern stabile in
  // Next.js 15 senza richiedere config Webpack/Turbopack specifica del bundler.
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });

  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Impossibile creare canvas 2D");

  await page.render({ canvasContext: ctx, viewport }).promise;

  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob fallito"))),
      "image/png"
    )
  );

  return new File([blob], pdfFile.name.replace(/\.pdf$/i, "") + ".png", {
    type: "image/png",
  });
}
