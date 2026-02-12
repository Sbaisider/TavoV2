/**
 * Repo fornitori: list, create, update. Unicità (tenant_id, lower(name)).
 */
import { db } from "@/lib/db";
import { suppliers } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

export type SupplierRow = {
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
  options?: { includeInactive?: boolean }
): Promise<SupplierRow[]> {
  const conditions = [eq(suppliers.tenantId, tenantId)];
  if (options?.includeInactive !== true) {
    conditions.push(eq(suppliers.isActive, true));
  }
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

export async function createSupplier(
  tenantId: string,
  input: { name: string; vat?: string | null; email?: string | null; phone?: string | null }
): Promise<SupplierRow> {
  const name = input.name.trim();
  const nameLower = name.toLowerCase();
  const existing = await db
    .select({ id: suppliers.id, name: suppliers.name, vat: suppliers.vat, email: suppliers.email, phone: suppliers.phone, isActive: suppliers.isActive, createdAt: suppliers.createdAt })
    .from(suppliers)
    .where(and(eq(suppliers.tenantId, tenantId), sql`lower(${suppliers.name}) = ${nameLower}`))
    .limit(1);
  if (existing.length > 0) {
    throw { code: "CONFLICT", message: "Fornitore con lo stesso nome già presente", details: { name } };
  }
  const [row] = await db
    .insert(suppliers)
    .values({
      tenantId,
      name,
      vat: input.vat?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      isActive: true,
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

export async function updateSupplier(
  tenantId: string,
  supplierId: string,
  patch: { name?: string; vat?: string | null; email?: string | null; phone?: string | null; isActive?: boolean }
): Promise<SupplierRow | null> {
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    const nameLower = name.toLowerCase();
    const existing = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(and(eq(suppliers.tenantId, tenantId), sql`lower(${suppliers.name}) = ${nameLower}`))
      .limit(1);
    if (existing.length > 0 && existing[0].id !== supplierId) {
      throw { code: "CONFLICT", message: "Fornitore con lo stesso nome già presente", details: { name } };
    }
  }
  const updates: Record<string, unknown> = {};
  if (patch.name !== undefined) updates.name = patch.name.trim();
  if (patch.vat !== undefined) updates.vat = patch.vat?.trim() || null;
  if (patch.email !== undefined) updates.email = patch.email?.trim() || null;
  if (patch.phone !== undefined) updates.phone = patch.phone?.trim() || null;
  if (patch.isActive !== undefined) updates.isActive = patch.isActive;
  if (Object.keys(updates).length === 0) {
    const [r] = await db
      .select({ id: suppliers.id, name: suppliers.name, vat: suppliers.vat, email: suppliers.email, phone: suppliers.phone, isActive: suppliers.isActive, createdAt: suppliers.createdAt })
      .from(suppliers)
      .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, supplierId)))
      .limit(1);
    return r ? { id: r.id, name: r.name, vat: r.vat ?? null, email: r.email ?? null, phone: r.phone ?? null, isActive: r.isActive, createdAt: r.createdAt } : null;
  }
  const [row] = await db
    .update(suppliers)
    .set(updates as Partial<typeof suppliers.$inferInsert>)
    .where(and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, supplierId)))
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

export async function getSupplier(tenantId: string, id: string): Promise<SupplierRow | null> {
  const [row] = await db
    .select({ id: suppliers.id, name: suppliers.name, vat: suppliers.vat, email: suppliers.email, phone: suppliers.phone, isActive: suppliers.isActive, createdAt: suppliers.createdAt })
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

export async function findOrCreateSupplierByName(
  tenantId: string,
  name: string,
  options?: { vat?: string | null }
): Promise<{ id: string; created: boolean }> {
  const trimmed = name.trim();
  const nameLower = trimmed.toLowerCase();
  const existing = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(and(eq(suppliers.tenantId, tenantId), sql`lower(${suppliers.name}) = ${nameLower}`))
    .limit(1);
  if (existing.length > 0) return { id: existing[0].id, created: false };
  const [row] = await db
    .insert(suppliers)
    .values({
      tenantId,
      name: trimmed,
      vat: options?.vat?.trim() || null,
      isActive: true,
    })
    .returning({ id: suppliers.id });
  if (!row) throw new Error("Creazione fornitore fallita");
  return { id: row.id, created: true };
}
