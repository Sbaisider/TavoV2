/**
 * TS-2.2 — Eval offline dell'estrazione DDT (FUORI CI: ogni run costa denaro).
 *
 * Uso:
 *   pnpm exec tsx --tsconfig tsconfig.scripts.json evals/ddt/run-eval.ts --samples <dir> --execute
 *
 * <dir> contiene coppie <nome>.png|jpg + <nome>.expected.json (le immagini dei
 * DDT reali NON si committano: contengono recapiti — restano in una cartella
 * locale; in repo vivono solo gli expected). Senza --execute stampa il piano.
 *
 * Metrica per campione: accuratezza per riga su quantity, unit, unitPriceCents
 * (match per rawName normalizzato); righe mancanti o in più contano come errori.
 * L'esito aggregato va ricopiato a mano in evals/ddt/REPORT.md.
 */
import fs from "node:fs";
import path from "node:path";
import { extractBollaFromImage } from "@/services/bolla-ocr.service";
import type { BollaPreview } from "@/services/bolla-ocr.service";

type ExpectedLine = { rawName: string; quantity: number; unit: string | null; unitPriceCents: number | null };
type Expected = { supplierName: string | null; documentRef: string | null; lines: ExpectedLine[] };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function scoreSample(got: BollaPreview, expected: Expected) {
  const byName = new Map(expected.lines.map((l) => [norm(l.rawName), l]));
  let matchedFields = 0;
  let totalFields = expected.lines.length * 3;
  let missing = 0;
  const seen = new Set<string>();
  for (const line of got.lines) {
    const exp = byName.get(norm(line.rawName));
    if (!exp) continue;
    seen.add(norm(line.rawName));
    if (Math.abs(line.quantity - exp.quantity) < 0.001) matchedFields++;
    if ((line.unit ?? null) === exp.unit) matchedFields++;
    if ((line.unitPriceCents ?? null) === exp.unitPriceCents) matchedFields++;
  }
  for (const key of byName.keys()) if (!seen.has(key)) missing++;
  const extra = got.lines.filter((l) => !byName.has(norm(l.rawName))).length;
  return { accuracy: totalFields ? matchedFields / totalFields : 0, missing, extra };
}

async function main(): Promise<void> {
  const samplesIdx = process.argv.indexOf("--samples");
  const dir = samplesIdx > -1 ? process.argv[samplesIdx + 1] : null;
  const execute = process.argv.includes("--execute");
  if (!dir) {
    console.error("Manca --samples <dir>");
    process.exit(1);
  }
  const images = fs
    .readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .sort();
  console.log(`Campioni trovati: ${images.length} in ${dir}`);
  if (!execute) {
    console.log("Dry-run (ogni run costa denaro): aggiungi --execute per lanciare davvero.");
    return;
  }

  // L'eval passa dal gateway con un tenant fittizio: serve un DB con il piano
  // pilot (DATABASE_URL) e ANTHROPIC_API_KEY. I risultati finiscono in ai_requests
  // di quel DB: usare un DB usa-e-getta, mai data/sqlite.db.
  const tenantId = process.env.EVAL_TENANT_ID;
  if (!tenantId) {
    console.error("Manca EVAL_TENANT_ID (tenant con piano pilot e consenso attivo nel DB indicato).");
    process.exit(1);
  }

  let sum = 0;
  for (const img of images) {
    const expectedPath = path.join(dir, img.replace(/\.[a-z0-9]+$/i, "") + ".expected.json");
    if (!fs.existsSync(expectedPath)) {
      console.warn(`SKIP ${img}: manca ${path.basename(expectedPath)}`);
      continue;
    }
    const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8")) as Expected;
    const buffer = fs.readFileSync(path.join(dir, img));
    const mime = img.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    const res = await extractBollaFromImage({
      buffer,
      mimeType: mime,
      tenantId,
      userId: null,
      requestId: `eval-${img}`,
    });
    if (!res.ok) {
      console.log(`${img}: ERRORE ${res.code}`);
      continue;
    }
    const score = scoreSample(res.data, expected);
    sum += score.accuracy;
    console.log(
      `${img}: accuratezza ${(score.accuracy * 100).toFixed(1)}% · righe mancanti ${score.missing} · extra ${score.extra} · confidence ${res.data.confidence}`
    );
  }
  console.log(`\nMedia: ${((sum / images.length) * 100).toFixed(1)}% su ${images.length} campioni`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
