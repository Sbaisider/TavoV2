// POST /api/console/magazzino/catalog/import-csv - Import catalogo da CSV (multipart o text)
// CSV: name, unit, [alias1, alias2, ...] - header opzionale "name,unit,aliases"
// Dedup per normalized name + aliases (findOrCreateByNormalizedName, addAlias idempotente)
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { findOrCreateByNormalizedName } from "@/services/products.repo";
import { addAlias } from "@/services/aliases.service";
import { z } from "zod";

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === "," && !inQuotes) {
      out.push(cur.trim().replace(/^"|"$/g, ""));
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur.trim().replace(/^"|"$/g, ""));
  return out;
}

function parseCsvBody(text: string): { name: string; unit: string; aliases: string[] }[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows: { name: string; unit: string; aliases: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = parseCsvLine(lines[i]);
    if (parts.length < 2) continue;
    const name = (parts[0] ?? "").trim();
    const unit = (parts[1] ?? "pz").trim() || "pz";
    const rest = (parts.slice(2).join(",") ?? "").trim();
    const aliases = rest ? rest.split(/[;,|]/).map((a) => a.trim()).filter(Boolean) : [];
    if (!name) continue;
    if (i === 0 && name.toLowerCase() === "name" && (unit.toLowerCase() === "unit" || unit.toLowerCase() === "aliases")) {
      continue;
    }
    rows.push({ name, unit, aliases });
  }
  return rows;
}

const RowSchema = z.object({
  name: z.string().min(1),
  unit: z.string().min(1),
  aliases: z.array(z.string()),
});

export async function POST(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    let raw = "";
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") ?? formData.get("csv");
      if (!file || typeof file === "string") {
        return fail("VALIDATION_ERROR", "File CSV richiesto (campo file o csv)", 400, { durationMs: performance.now() - started });
      }
      const blob = file as Blob;
      raw = await blob.text();
    } else {
      raw = await req.text();
    }
    if (!raw.trim()) {
      return fail("VALIDATION_ERROR", "Contenuto CSV vuoto", 400, { durationMs: performance.now() - started });
    }

    const rows = parseCsvBody(raw);
    const validated = rows.map((r) => RowSchema.safeParse(r));
    const errors: string[] = [];
    const validRows: { name: string; unit: string; aliases: string[] }[] = [];
    validated.forEach((v, i) => {
      if (v.success) validRows.push(v.data);
      else errors.push(`Riga ${i + 1}: ${v.error.errors[0]?.message ?? "non valida"}`);
    });

    let created = 0;
    let skipped = 0;
    let aliasCount = 0;

    for (const row of validRows) {
      const { id: productId, created: prodCreated } = await findOrCreateByNormalizedName(session.tid, {
        name: row.name,
        unit: row.unit,
      });
      if (prodCreated) created++; else skipped++;

      for (const alias of row.aliases) {
        const { created: aliasCreated } = await addAlias(session.tid, productId, alias);
        if (aliasCreated) aliasCount++;
      }
    }

    return respond(
      {
        created,
        skipped,
        aliasCreated: aliasCount,
        rowsProcessed: validRows.length,
        errors: errors.length ? errors : undefined,
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/CATALOG/IMPORT-CSV] POST error:", e);
    return fail("SERVER_ERROR", "Errore import CSV", 500, { durationMs: performance.now() - started });
  }
}
