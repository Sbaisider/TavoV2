// src/services/suppliers.service.ts
/**
 * Fornitori: CRUD multi-tenant.
 */
import { db } from "@/lib/db";
import { suppliers } from "@/db/schema";
import { eq, and, sql, ilike } from "drizzle-orm";

export type Supplier = {
  id: string;
  name: string;
  vat: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: Date | null;
};

export async function listSuppliers(
  tenantId: string,
  options?: { activeOnly?: boolean; search?: string }
): Promise<Supplier[]> {
  const conditions = [eq(suppliers.tenantId, tenantId)];
  if (options?.activeOnly) conditions.push(eq(suppliers.isActive, true));
  if (options?.search?.trim()) conditions.push(ilike(suppliers.name, `%${options.search.trim()}%`));

  const rows = await db
    .select({
      id: suppliers.id,
      name: suppliers.name,
      vat: suppliers.vat,
      email: suppliers.email,
      phone: suppliers.phone,
      isActive: suppliers.isActive,
      createdAt: suppliers.createdAt,
    })
    .from(suppliers)
    .where(and(...conditions))
    .orderBy(suppliers.name);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    vat: r.vat ?? null,
    email: r.email ?? null,
    phone: r.phone ?? null,
    isActive: r.isActive,
    createdAt: r.createdAt,
  }));
}

export async function getSupplier(tenantId: string, id: string): Promise<Supplier | null> {
  const [row] = await db
    .select({
      id: suppliers.id,
      name: suppliers.name,
      vat: suppliers.vat,
      email: suppliers.email,
      phone: suppliers.phone,
      isActive: suppliers.isActive,
      createdAt: suppliers.createdAt,
    })
    .from(suppliers)
    .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, id)))
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    vat: row.vat ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

export type SupplierCreate = {
  name: string;
  vat?: string | null;
  email?: string | null;
  phone?: string | null;
  isActive?: boolean;
};

export async function createSupplier(
  tenantId: string,
  input: SupplierCreate
): Promise<Supplier> {
  const [row] = await db
    .insert(suppliers)
    .values({
      tenantId,
      name: input.name.trim(),
      vat: input.vat?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      isActive: input.isActive ?? true,
    })
    .returning({
      id: suppliers.id,
      name: suppliers.name,
      vat: suppliers.vat,
      email: suppliers.email,
      phone: suppliers.phone,
      isActive: suppliers.isActive,
      createdAt: suppliers.createdAt,
    });
  if (!row) throw new Error("Creazione fornitore fallita");
  return {
    id: row.id,
    name: row.name,
    vat: row.vat ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}

export type SupplierUpdate = Partial<SupplierCreate>;

export async function updateSupplier(
  tenantId: string,
  id: string,
  input: SupplierUpdate
): Promise<Supplier | null> {
  const [row] = await db
    .update(suppliers)
    .set({
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(input.vat !== undefined && { vat: input.vat?.trim() || null }),
      ...(input.email !== undefined && { email: input.email?.trim() || null }),
      ...(input.phone !== undefined && { phone: input.phone?.trim() || null }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    })
    .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, id)))
    .returning({
      id: suppliers.id,
      name: suppliers.name,
      vat: suppliers.vat,
      email: suppliers.email,
      phone: suppliers.phone,
      isActive: suppliers.isActive,
      createdAt: suppliers.createdAt,
    });
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    vat: row.vat ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt,
  };
}
