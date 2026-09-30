/**
 * Composizione PDF brandizzati Tavò (TS-2.4 punto 5): intestazione con
 * wordmark Tavò + nome del locale, dicitura «Generato da Tavò» in testa, tra
 * le sezioni e in coda. Il pdf-builder è solo testo (niente immagini): il
 * logo grafico del tenant arriverà con lo storage dei file (TS-4.2).
 */
import type { PdfTextLine } from "@/lib/reports/pdf-builder";

export type BrandedSection = {
  heading?: string;
  rows: PdfTextLine[];
};

export function buildBrandedReportLines(args: {
  clubName: string;
  title: string;
  subtitle?: string;
  sections: BrandedSection[];
}): PdfTextLine[] {
  const generatedAt = new Date().toLocaleString("it-IT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  });

  const lines: PdfTextLine[] = [
    { text: "TAVÒ", size: 22, bold: true },
    { text: args.clubName, size: 14, bold: true, gap: 2 },
    { text: args.title, size: 16, bold: true, gap: 2 },
  ];
  if (args.subtitle) lines.push({ text: args.subtitle, size: 10 });
  lines.push({ text: `Generato da Tavò il ${generatedAt}`, size: 9, gap: 12 });

  for (const section of args.sections) {
    if (section.heading) lines.push({ text: section.heading, size: 12, bold: true, gap: 4 });
    lines.push(...section.rows);
    lines.push({ text: "— Generato da Tavò —", size: 7, gap: 10 });
  }

  lines.push({
    text: "Documento generato automaticamente da Tavò. Verifica le quantità prima dell'invio.",
    size: 8,
    gap: 6,
  });
  return lines;
}
