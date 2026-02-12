// src/app/api/console/magazzino/products/route.ts
/*
GET /api/console/magazzino/products - Lista prodotti con ricerca
POST /api/console/magazzino/products - Crea nuovo prodotto
*/
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { products } from "@/db/schema";
import { eq, and, or, ilike, sql } from "drizzle-orm";
import { respond, fail, toIsoDate } from "@/app/api/utils/errors";
import { z } from "zod";

const ProductUnitEnum = z.enum(["bottle", "pcs", "kg"]);

const CreateProductSchema = z.object({
  sku: z.string().optional(),
  name: z.string().min(1, "Nome prodotto richiesto"),
  unit: ProductUnitEnum,
  category: z.string().optional(),
  barcode: z.string().optional(),
  active: z.boolean().optional().default(true),
});

const UpdateProductSchema = CreateProductSchema.partial();

export async function GET(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, {
        durationMs: performance.now() - started,
      });
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, {
        durationMs: performance.now() - started,
      });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const active = searchParams.get("active");

    // Query prodotti del tenant
    let query = db
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        unit: products.unit,
        category: products.category,
        barcode: products.barcode,
        active: products.active,
        createdAt: products.createdAt,
      })
      .from(products)
      .where(eq(products.tenantId, session.tid));

    // Filtro ricerca (nome, SKU, barcode)
    if (search) {
      query = query.where(
        and(
          eq(products.tenantId, session.tid),
          or(
            ilike(products.name, `%${search}%`),
            ilike(products.sku, `%${search}%`),
            ilike(products.barcode, `%${search}%`)
          )
        )
      );
    }

    // Filtro active
    if (active === "true") {
      query = query.where(and(eq(products.tenantId, session.tid), eq(products.active, true)));
    } else if (active === "false") {
      query = query.where(and(eq(products.tenantId, session.tid), eq(products.active, false)));
    }

    const productList = await query.orderBy(products.name);

    return respond(
      {
        products: productList.map((p) => ({
          id: p.id,
          sku: p.sku || null,
          name: p.name,
          unit: p.unit,
          category: p.category || null,
          barcode: p.barcode || null,
          active: p.active,
          createdAt: p.createdAt?.toISOString() || null,
        })),
      },
      200,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/PRODUCTS] GET error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante il caricamento dei prodotti", 500, {
      durationMs: performance.now() - started,
    });
  }
}

export async function POST(req: Request) {
  const started = performance.now();
  try {
    const session = await readSession();
    if (!session) {
      return fail("UNAUTHENTICATED", "Non autenticato", 401, {
        durationMs: performance.now() - started,
      });
    }

    if (!session.tid) {
      return fail("NO_TENANT", "Nessun tenant selezionato", 400, {
        durationMs: performance.now() - started,
      });
    }

    const body = await req.json().catch(() => ({}));
    const validation = CreateProductSchema.safeParse(body);
    if (!validation.success) {
      return fail("VALIDATION_ERROR", validation.error.errors[0].message, 400, {
        durationMs: performance.now() - started,
      });
    }

    const data = validation.data;

    // Verifica SKU univoco se fornito
    if (data.sku) {
      const existing = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.tenantId, session.tid), eq(products.sku, data.sku)))
        .limit(1);

      if (existing.length > 0) {
        return fail("CONFLICT", "SKU già esistente per questo tenant", 409, {
          durationMs: performance.now() - started,
        });
      }
    }

    // Verifica barcode univoco se fornito
    if (data.barcode) {
      const existing = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.tenantId, session.tid), eq(products.barcode, data.barcode)))
        .limit(1);

      if (existing.length > 0) {
        return fail("CONFLICT", "Barcode già esistente per questo tenant", 409, {
          durationMs: performance.now() - started,
        });
      }
    }

    // Crea prodotto
    const [newProduct] = await db
      .insert(products)
      .values({
        tenantId: session.tid,
        sku: data.sku || null,
        name: data.name,
        unit: data.unit,
        category: data.category || null,
        barcode: data.barcode || null,
        active: data.active ?? true,
      })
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

    return respond(
      {
        product: {
          id: newProduct.id,
          sku: newProduct.sku || null,
          name: newProduct.name,
          unit: newProduct.unit,
          category: newProduct.category || null,
          barcode: newProduct.barcode || null,
          active: newProduct.active,
          createdAt: toIsoDate(newProduct.createdAt) ?? null,
        },
      },
      201,
      { durationMs: performance.now() - started }
    );
  } catch (e: unknown) {
    if (process.env.NODE_ENV === "development") {
      console.error("[CONSOLE/MAGAZZINO/PRODUCTS] POST error:", e);
    }
    return fail("SERVER_ERROR", "Errore durante la creazione del prodotto", 500, {
      durationMs: performance.now() - started,
    });
  }
}
