import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as taxonomies from "@/services/product-taxonomies.service";
import { getHttpStatusForTaxonomyErrorCode } from "@/services/product-taxonomies.service";

const WRITE_ROLES = ["owner", "admin", "manager"] as const;

/** GET /api/club/[clubSlug]/product-categories?activeOnly=1 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  const ctx = await requireMembership(tenant.id, auth.session);
  if (!ctx) return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso al club negato", requestId), { status: 403 });

  const activeOnly = request.nextUrl.searchParams.get("activeOnly") === "1";
  const list = await taxonomies.listCategories(tenant.id, { activeOnly });
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/club/[clubSlug]/product-categories  Body: { name, sortOrder? } */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Club non trovato", requestId), { status: 404 });
  const ctx = await requireTenantRole(tenant.id, auth.session, WRITE_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono gestire le categorie", requestId),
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

  const result = await taxonomies.createCategory(tenant.id, {
    name: typeof rec.name === "string" ? rec.name : "",
    sortOrder: typeof rec.sortOrder === "number" ? rec.sortOrder : undefined,
  });
  if (!result.ok) {
    const status = getHttpStatusForTaxonomyErrorCode(result.code);
    return NextResponse.json(jsonErrorStructured(result.code, result.message, requestId), { status });
  }
  return NextResponse.json(jsonSuccess(result.data, requestId));
}
