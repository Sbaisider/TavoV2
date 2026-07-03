/**
 * Generatore PDF minimale, ZERO dipendenze (stessa filosofia di csv-builder.ts).
 *
 * Produce una o più pagine A4 di testo Helvetica / Helvetica-Bold con
 * WinAnsiEncoding (accentate italiane à è ì ò ù é + simbolo €). Sufficiente per
 * ricevute/scontrini di pagamento; NON gestisce immagini, grafica vettoriale o
 * a-capo automatico (spezzare le righe troppo lunghe a monte).
 *
 * Output: byte di un PDF 1.4 valido (xref classico). Verificabile rileggendone il
 * testo con `pdfjs-dist`, già presente nel progetto (vedi test).
 */

export type PdfTextLine = {
  text: string;
  /** Corpo font in punti (default 11). */
  size?: number;
  bold?: boolean;
  /** Spazio extra (punti) sotto la riga, oltre all'interlinea. */
  gap?: number;
};

const PAGE_W = 595; // A4 a 72 dpi
const PAGE_H = 842;
const MARGIN = 56;

function strBytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xff);
  return out;
}

/** Carattere → byte WinAnsi (Latin-1 in 0xA0–0xFF coincide con WinAnsi; € = 0x80). */
function winAnsiByte(code: number): number {
  if (code === 0x20ac) return 0x80; // €
  if (code <= 0xff) return code; // ASCII + Latin-1 supplement
  return 0x3f; // '?' per ciò che non è rappresentabile in WinAnsi
}

/** Stringa → byte WinAnsi con escape PDF di '(' ')' '\\'. */
function encodePdfText(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const b = winAnsiByte(ch.codePointAt(0) ?? 0x3f);
    if (b === 0x28 || b === 0x29 || b === 0x5c) out.push(0x5c); // \( \) \\
    out.push(b);
  }
  return out;
}

/** Dispone le righe in una pagina finché c'è spazio; ritorna i byte del content stream e l'indice non consumato. */
function buildPageContent(lines: PdfTextLine[], start: number): { body: number[]; end: number } {
  const body: number[] = [];
  let y = PAGE_H - MARGIN;
  let i = start;
  for (; i < lines.length; i++) {
    const ln = lines[i]!;
    const size = ln.size ?? 11;
    const leading = size * 1.35 + (ln.gap ?? 0);
    // Sempre almeno una riga per pagina; poi si va a capo pagina quando si sfora il margine.
    if (i > start && y - leading < MARGIN) break;
    const font = ln.bold ? "/F2" : "/F1";
    body.push(...strBytes(`BT ${font} ${size} Tf 1 0 0 1 ${MARGIN} ${Math.round(y)} Tm (`));
    body.push(...encodePdfText(ln.text));
    body.push(...strBytes(") Tj ET\n"));
    y -= leading;
  }
  return { body, end: i };
}

function pad10(n: number): string {
  return n.toString().padStart(10, "0");
}

/**
 * Costruisce il PDF dato l'elenco di righe di testo. Object graph:
 *   1 Catalog · 2 Pages (MediaBox + Resources/Font ereditati) · 3 Helvetica ·
 *   4 Helvetica-Bold · poi, per pagina, una coppia (content stream, page).
 */
export function buildTextPdf(lines: PdfTextLine[]): Uint8Array {
  const pageBodies: number[][] = [];
  let idx = 0;
  if (lines.length === 0) {
    pageBodies.push([]);
  } else {
    while (idx < lines.length) {
      const { body, end } = buildPageContent(lines, idx);
      pageBodies.push(body);
      idx = end === idx ? idx + 1 : end; // guardia anti-loop
    }
  }

  const pageCount = pageBodies.length;
  // Numerazione: 1..4 fissi, poi per pagina p (0-based): content = 5+2p, page = 6+2p.
  const contentObjNum = (p: number) => 5 + 2 * p;
  const pageObjNum = (p: number) => 6 + 2 * p;
  const totalObjs = 4 + 2 * pageCount;

  const objects: number[][] = new Array(totalObjs + 1); // index = objNum (1-based); [0] inutilizzato

  objects[1] = strBytes("<< /Type /Catalog /Pages 2 0 R >>");

  const kids = Array.from({ length: pageCount }, (_, p) => `${pageObjNum(p)} 0 R`).join(" ");
  objects[2] = strBytes(
    `<< /Type /Pages /Count ${pageCount} /Kids [${kids}] ` +
      `/MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`
  );
  objects[3] = strBytes(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
  );
  objects[4] = strBytes(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  );

  for (let p = 0; p < pageCount; p++) {
    const body = pageBodies[p]!;
    const stream = [
      ...strBytes(`<< /Length ${body.length} >>\nstream\n`),
      ...body,
      ...strBytes("\nendstream"),
    ];
    objects[contentObjNum(p)] = stream;
    objects[pageObjNum(p)] = strBytes(
      `<< /Type /Page /Parent 2 0 R /Contents ${contentObjNum(p)} 0 R >>`
    );
  }

  // Serializzazione + offset per xref.
  const out: number[] = [];
  out.push(...strBytes("%PDF-1.4\n"));
  const offsets: number[] = new Array(totalObjs + 1).fill(0);
  for (let n = 1; n <= totalObjs; n++) {
    offsets[n] = out.length;
    out.push(...strBytes(`${n} 0 obj\n`));
    out.push(...objects[n]!);
    out.push(...strBytes("\nendobj\n"));
  }

  const xrefStart = out.length;
  out.push(...strBytes(`xref\n0 ${totalObjs + 1}\n`));
  out.push(...strBytes("0000000000 65535 f\r\n"));
  for (let n = 1; n <= totalObjs; n++) {
    out.push(...strBytes(`${pad10(offsets[n]!)} 00000 n\r\n`));
  }
  out.push(...strBytes(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\n`));
  out.push(...strBytes(`startxref\n${xrefStart}\n%%EOF\n`));

  return Uint8Array.from(out);
}
