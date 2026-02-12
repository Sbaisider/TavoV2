// POST /api/console/magazzino/catalog/import-preset - Catalogo preset + alias (idempotente)
import { readSession } from "@/lib/auth";
import { respond, fail } from "@/app/api/utils/errors";
import { findOrCreateByNormalizedName } from "@/services/products.repo";
import { addAlias } from "@/services/aliases.service";

const PRESET = [
  { name: "Vodka", unit: "bottle", aliases: ["vodka", "vodka bottle"] },
  { name: "Rum", unit: "bottle", aliases: ["rum", "rum bottle"] },
  { name: "Gin", unit: "bottle", aliases: ["gin", "gin bottle"] },
  { name: "Whisky", unit: "bottle", aliases: ["whisky", "whiskey"] },
  { name: "Tequila", unit: "bottle", aliases: ["tequila"] },
  { name: "Birra 33cl", unit: "bottle", aliases: ["birra 33", "birra 33cl", "bottiglia 33"] },
  { name: "Birra 66cl", unit: "bottle", aliases: ["birra 66", "birra 66cl"] },
  { name: "Acqua", unit: "bottle", aliases: ["acqua", "water"] },
  { name: "Coca Cola", unit: "bottle", aliases: ["coca", "coca cola", "cola"] },
  { name: "Red Bull", unit: "bottle", aliases: ["red bull", "redbull"] },
];

export async function POST() {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) return fail("UNAUTHENTICATED", "Non autenticato", 401, { durationMs: performance.now() - started });
    if (!session.tid) return fail("NO_TENANT", "Nessun tenant selezionato", 400, { durationMs: performance.now() - started });

    let created = 0;
    let skipped = 0;
    const aliasCreated: string[] = [];

    for (const item of PRESET) {
      const { id: productId, created: prodCreated } = await findOrCreateByNormalizedName(session.tid, {
        name: item.name,
        unit: item.unit,
      });
      if (prodCreated) created++; else skipped++;

      for (const alias of item.aliases ?? []) {
        const { created: aliasAdded } = await addAlias(session.tid, productId, alias);
        if (aliasAdded) aliasCreated.push(alias);
      }
    }

    return respond(
      { created, skipped, aliasCreated: aliasCreated.length },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") console.error("[CONSOLE/MAGAZZINO/CATALOG/IMPORT-PRESET] POST error:", e);
    return fail("SERVER_ERROR", "Errore import preset", 500, { durationMs: performance.now() - started });
  }
}
