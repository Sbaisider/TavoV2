import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as formatsRepo from "@/repos/formats.repo";

const ALLOWED_ROLES = ["owner", "admin", "manager"] as const;

/** GET /api/formats?tenantId=... — list formats for the club (any member can view). */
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

  const list = await formatsRepo.listByTenantId(tenantId);
  return NextResponse.json(jsonSuccess(list, requestId));
}

/** POST /api/formats — create a format (owner/admin/manager). */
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

  const { tenantId, name, description } = body;
  if (typeof tenantId !== "string" || typeof name !== "string") {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "tenantId and name are required", requestId),
      { status: 400 }
    );
  }

  const trimmedName = name.trim();
  if (trimmedName.length < 2 || trimmedName.length > 80) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "Il nome del format deve essere tra 2 e 80 caratteri", requestId),
      { status: 400 }
    );
  }

  const desc =
    description === undefined || description === null
      ? null
      : typeof description === "string"
        ? description.trim() || null
        : null;
  const MAX_DESCRIPTION_LENGTH = 500;
  if (desc !== null && desc.length > MAX_DESCRIPTION_LENGTH) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", `La descrizione non può superare ${MAX_DESCRIPTION_LENGTH} caratteri`, requestId),
      { status: 400 }
    );
  }

  const ctx = await requireTenantRole(tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono creare format", requestId),
      { status: 403 }
    );
  }

  const existing = await formatsRepo.findByNameAndTenantId(tenantId, trimmedName);
  if (existing) {
    return NextResponse.json(
      jsonErrorStructured("DUPLICATE_FORMAT_NAME", "Un format con questo nome esiste già", requestId),
      { status: 409 }
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await formatsRepo.create({
      id,
      tenantId,
      name: trimmedName,
      description: desc,
      createdAt: now,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isUniqueViolation =
      msg.includes("UNIQUE") ||
      msg.includes("unique constraint") ||
      (typeof (err as { code?: string })?.code === "string" && (err as { code: string }).code === "SQLITE_CONSTRAINT_UNIQUE");
    if (isUniqueViolation) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_FORMAT_NAME", "Un format con questo nome esiste già", requestId),
        { status: 409 }
      );
    }
    throw err;
  }
  return NextResponse.json(
    jsonSuccess({ id, tenantId, name: trimmedName, description: desc, createdAt: now }, requestId)
  );
}
