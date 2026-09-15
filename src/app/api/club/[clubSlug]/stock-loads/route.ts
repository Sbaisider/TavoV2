import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as stockLoadsService from "@/services/stock-loads.service";
import { getHttpStatusForStockLoadErrorCode } from "@/services/stock-loads.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/**
 * GET /api/club/[clubSlug]/stock-loads
 * Lista carichi (bolle) del tenant, dal più recente al meno recente.
 * Read accessibile a qualsiasi membership.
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

  const list = await stockLoadsService.listLoads(tenant.id);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/**
 * POST /api/club/[clubSlug]/stock-loads
 * Crea un nuovo carico bolla. Solo owner/admin/manager.
 * Body: { supplierName?, documentRef?, notes?, lines: Array<ExistingProductLine | NewProductLine> }
 * Le righe entrano nel magazzino centrale in transazione atomica.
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
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono caricare bolle", requestId),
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

  const payload: stockLoadsService.CreateLoadPayload = {
    supplierName: typeof rec.supplierName === "string" ? rec.supplierName : null,
    documentRef: typeof rec.documentRef === "string" ? rec.documentRef : null,
    notes: typeof rec.notes === "string" ? rec.notes : null,
    lines: Array.isArray(rec.lines)
      ? (rec.lines as Array<stockLoadsService.ExistingProductLine | stockLoadsService.NewProductLine>)
      : [],
  };

  const result = await stockLoadsService.createLoad(tenant.id, auth.session.uid, payload);
  if (!result.ok) {
    const status = getHttpStatusForStockLoadErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
