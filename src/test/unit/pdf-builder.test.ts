import { describe, it, expect } from "vitest";
import { buildTextPdf } from "@/lib/reports/pdf-builder";

function toLatin1(u8: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]!);
  return s;
}

describe("buildTextPdf (T2 ricevuta PDF)", () => {
  it("produce un PDF ben formato con il testo dato e xref corretto", () => {
    const pdf = buildTextPdf([
      { text: "Ricevuta pagamento", size: 18, bold: true },
      { text: "Totale cover: 35,50 €", size: 11 },
    ]);
    const s = toLatin1(pdf);

    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("Ricevuta pagamento");
    expect(s).toContain("/Helvetica-Bold");
    expect(s).toContain("/WinAnsiEncoding");
    // € → byte 0x80 (WinAnsi)
    expect(Array.from(pdf).includes(0x80)).toBe(true);

    // xref: ogni offset deve puntare all'header "N 0 obj"
    const startMatch = s.match(/startxref\s+(\d+)/);
    expect(startMatch).toBeTruthy();
    const xrefStart = Number(startMatch![1]);
    const xrefRegion = s.slice(xrefStart);
    expect(xrefRegion.startsWith("xref")).toBe(true);

    const head = xrefRegion.match(/xref\s+0\s+(\d+)/);
    expect(head).toBeTruthy();
    const size = Number(head![1]);

    const entries = [...xrefRegion.matchAll(/(\d{10}) (\d{5}) (n|f)/g)];
    expect(entries.length).toBe(size);
    expect(entries[0]![3]).toBe("f"); // entry 0 libera
    for (let n = 1; n < size; n++) {
      const off = Number(entries[n]![1]);
      expect(s.slice(off, off + `${n} 0 obj`.length)).toBe(`${n} 0 obj`);
    }
  });

  it("pagina automaticamente i contenuti lunghi", () => {
    const lines = Array.from({ length: 120 }, (_, i) => ({ text: `Riga ${i}`, size: 11 }));
    const pdf = buildTextPdf(lines);
    const s = toLatin1(pdf);
    const pageCount = (s.match(/\/Type \/Page \/Parent/g) || []).length;
    expect(pageCount).toBeGreaterThan(1);
  });
});
