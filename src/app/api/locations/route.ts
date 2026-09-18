import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as locationsRepo from "@/repos/locations.repo";
import { checkLimit } from "@/modules/core/entitlements/entitlements.service";

const ALLOWED_ROLES = ["owner", "admin", "manager"] as const;

function slugFromName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-_]/g, "");
}

/** GET /api/locations?tenantId=... — list locations for the club (any member can view). */
export async function GET(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const tenantId = request.nextUrl.searchParams.get("tenantId");
  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId is required", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireMembership(tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato a questo spazio", requestId),
      { status: 403 }
    );
  }

  const list = await locationsRepo.listByTenantId(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/locations — create a location (owner/admin/manager). */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", requestId),
      { status: 400 }
    );
  }

  const { tenantId, name, slug, kind } = body;
  if (typeof tenantId !== "string" || typeof name !== "string") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId and name are required", requestId),
      { status: 400 }
    );
  }

  const trimmedName = name.trim();
  if (trimmedName.length < 2 || trimmedName.length > 120) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Il nome deve essere tra 2 e 120 caratteri", requestId),
      { status: 400 }
    );
  }

  const ctx = await requireTenantRole(tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono creare sedi", requestId),
      { status: 403 }
    );
  }

  // TS-1.1 (G-02): limite di piano sulle sedi. Assente/null = illimitato.
  const currentLocations = await locationsRepo.listByTenantId(tenantId);
  const limitCheck = await checkLimit(tenantId, "locations.max", currentLocations.length);
  if (!limitCheck.ok) {
    return NextResponse.json(
      jsonErrorStructured(limitCheck.code, "Limite di sedi del piano raggiunto", requestId),
      { status: limitCheck.httpStatus }
    );
  }

  const existingName = await locationsRepo.findByNameAndTenantId(tenantId, trimmedName);
  if (existingName) {
    return NextResponse.json(
      jsonErrorStructured("DUPLICATE_NAME", "Una sede con questo nome esiste già", requestId),
      { status: 409 }
    );
  }

  const finalSlug =
    typeof slug === "string" && slug.trim()
      ? slug.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-_]/g, "")
      : slugFromName(trimmedName);
  if (!finalSlug) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Impossibile generare uno slug dal nome", requestId),
      { status: 400 }
    );
  }

  const existingSlug = await locationsRepo.findBySlugAndTenantId(tenantId, finalSlug);
  if (existingSlug) {
    return NextResponse.json(
      jsonErrorStructured("DUPLICATE_SLUG", "Una sede con questo slug esiste già", requestId),
      { status: 409 }
    );
  }

  const kindVal =
    kind === undefined || kind === null
      ? null
      : typeof kind === "string"
        ? kind.trim() || null
        : null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await locationsRepo.create({
      id,
      tenantId,
      name: trimmedName,
      slug: finalSlug,
      kind: kindVal,
      timezone: "Europe/Rome",
      address: null,
      settingsJson: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isUniqueViolation =
      msg.includes("UNIQUE") ||
      msg.includes("unique constraint") ||
      (typeof (err as { code?: string })?.code === "string" &&
        (err as { code: string }).code === "SQLITE_CONSTRAINT_UNIQUE");
    if (isUniqueViolation) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE", "Una sede con questo nome o slug esiste già", requestId),
        { status: 409 }
      );
    }
    throw err;
  }

  const location = await locationsRepo.getById(id);
  return NextResponse.json(
    jsonSuccess(location ?? { id, tenantId, name: trimmedName, slug: finalSlug, kind: kindVal, isActive: true, createdAt: now, updatedAt: now }, requestId)
  );
}
