import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as productsService from "@/services/products.service";
import { getHttpStatusForProductErrorCode } from "@/services/products.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/products?includeArchived=1
 * Lista prodotti del catalogo. Qualsiasi membership può leggere.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 });
  }

  const includeArchived = request.nextUrl.searchParams.get("includeArchived") === "1";
  const list = await productsService.listProducts(tenant.id, { activeOnly: !includeArchived });
  return NextResponse.json(jsonSuccess(list, requestId));
}

/**
 * POST /api/club/[clubSlug]/products
 * Crea un prodotto. Solo owner/admin/manager.
 * Body: { name, category, defaultPriceCents, sortOrder? }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);

  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  }

  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono gestire il catalogo", requestId),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "JSON non valido", requestId), { status: 400 });
  }
  const rec = body !== null && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  const result = await productsService.createProduct(tenant.id, {
    name: typeof rec.name === "string" ? rec.name : "",
    category: typeof rec.category === "string" ? rec.category : "",
    defaultPriceCents: typeof rec.defaultPriceCents === "number" ? rec.defaultPriceCents : NaN,
    sortOrder: typeof rec.sortOrder === "number" ? rec.sortOrder : undefined,
    description: typeof rec.description === "string" ? rec.description : null,
    volumeLabel: typeof rec.volumeLabel === "string" ? rec.volumeLabel : null,
    notes: typeof rec.notes === "string" ? rec.notes : null,
    packSize:
      typeof rec.packSize === "number"
        ? rec.packSize
        : rec.packSize === null
        ? null
        : undefined,
  }, auth.session.uid);

  if (!result.ok) {
    const status = getHttpStatusForProductErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
