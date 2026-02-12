// src/app/api/console/magazzino/products/[id]/route.ts
/*
PATCH /api/console/magazzino/products/[id] - Aggiorna prodotto
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { products } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { respond, fail, toIsoDate } from "@/app/api/utils/errors";
import { z } from "zod";

const ProductUnitEnum = z.enum(["bottle", "pcs", "kg"]);

const UpdateProductSchema = z.object({
  sku: z.string().optional(),
  name: z.string().min(1).optional(),
  unit: ProductUnitEnum.optional(),
  category: z.string().optional().nullable(),
  barcode: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

function isUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401);
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400);
    }

    const { id } = await params;
    if (!isUuid(id)) {
      return fail("BAD_REQUEST", "Invalid product ID", 400);
    }

    const body = await req.json().catch(() => ({}));
    const validation = UpdateProductSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400);
    }

    const data = validation.data;

    // Verifica che il prodotto esista e appartenga al tenant
    const [existing] = await db
      .select({ id: products.id, sku: products.sku, barcode: products.barcode })
      .from(products)
      .where(and(eq(products.id, id), eq(products.tenantId, session.tid)))
      .limit(1);

    if (!existing) {
      return fail("NOT_FOUND", "Prodotto non trovato", 404);
    }

    // Verifica SKU univoco se fornito e diverso da quello attuale
    if (data.sku !== undefined && data.sku !== existing.sku) {
      const duplicate = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.tenantId, session.tid), eq(products.sku, data.sku)))
        .limit(1);

      if (duplicate.length > 0) {
        return fail("CONFLICT", "SKU già esistente per questo tenant", 409);
      }
    }

    // Verifica barcode univoco se fornito e diverso da quello attuale
    if (data.barcode !== undefined && data.barcode !== existing.barcode) {
      const duplicate = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.tenantId, session.tid), eq(products.barcode, data.barcode || "")))
        .limit(1);

      if (duplicate.length > 0) {
        return fail("CONFLICT", "Barcode già esistente per questo tenant", 409);
      }
    }

    // Aggiorna prodotto
    const updateData: any = {};
    if (data.sku !== undefined) updateData.sku = data.sku || null;
    if (data.name !== undefined) updateData.name = data.name;
    if (data.unit !== undefined) updateData.unit = data.unit;
    if (data.category !== undefined) updateData.category = data.category || null;
    if (data.barcode !== undefined) updateData.barcode = data.barcode || null;
    if (data.active !== undefined) updateData.active = data.active;

    const [updated] = await db
      .update(products)
      .set(updateData)
      .where(and(eq(products.id, id), eq(products.tenantId, session.tid)))
      .returning({
        id: products.id,
        sku: products.sku,
        name: products.name,
        unit: products.unit,
        category: products.category,
        barcode: products.barcode,
        active: products.active,
        createdAt: products.createdAt,
      });

    if (!updated) {
      return fail("NOT_FOUND", "Prodotto non trovato", 404);
    }

    return respond({
      product: {
        id: updated.id,
        sku: updated.sku || null,
        name: updated.name,
        unit: updated.unit,
        category: updated.category || null,
        barcode: updated.barcode || null,
        active: updated.active,
        createdAt: toIsoDate(updated.createdAt) ?? null,
      },
    });
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/PRODUCTS/PATCH] error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante l'aggiornamento del prodotto", 500);
  }
}
