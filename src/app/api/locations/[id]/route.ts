import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as locationsRepo from "@/repos/locations.repo";

const ALLOWED_ROLES = ["owner", "admin", "manager"] as const;

type Params = { params: Promise<{ id: string }> };

/** GET /api/locations/:id — get a single location (any member can view). */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const location = await locationsRepo.getById(id);
  if (!location) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Sede non trovata", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireMembership(location.tenantId, auth.session);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Accesso non autorizzato a questa sede", requestId),
      { status: 403 }
    );
  }

  return NextResponse.json(jsonSuccess(location, requestId));
}

/** PATCH /api/locations/:id — update a location (owner/admin/manager). */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }

  const { id } = await params;
  const location = await locationsRepo.getById(id);
  if (!location) {
    return NextResponse.json(
      jsonErrorStructured("NOT_FOUND", "Sede non trovata", requestId),
      { status: 404 }
    );
  }

  const ctx = await requireTenantRole(location.tenantId, auth.session, ALLOWED_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Solo owner, admin o manager possono modificare sedi", requestId),
      { status: 403 }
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

  const updates: locationsRepo.UpdateLocation = { updatedAt: new Date().toISOString() };

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 120) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Il nome deve essere tra 2 e 120 caratteri", requestId),
        { status: 400 }
      );
    }
    const existingName = await locationsRepo.findByNameAndTenantId(location.tenantId, name);
    if (existingName && existingName.id !== id) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_NAME", "Una sede con questo nome esiste già", requestId),
        { status: 409 }
      );
    }
    updates.name = name;
  }

  if (body.slug !== undefined) {
    const slug =
      typeof body.slug === "string"
        ? body.slug.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-_]/g, "")
        : "";
    if (slug) {
      const existingSlug = await locationsRepo.findBySlugAndTenantId(location.tenantId, slug);
      if (existingSlug && existingSlug.id !== id) {
        return NextResponse.json(
          jsonErrorStructured("DUPLICATE_SLUG", "Una sede con questo slug esiste già", requestId),
          { status: 409 }
        );
      }
      updates.slug = slug;
    }
  }

  if (body.kind !== undefined) {
    updates.kind =
      body.kind === null || body.kind === ""
        ? null
        : typeof body.kind === "string"
          ? body.kind.trim() || null
          : null;
  }

  if (body.isActive !== undefined) {
    updates.isActive = Boolean(body.isActive);
  }

  if (body.timezone !== undefined) {
    // locations.timezone is NOT NULL in the DB: ignore null/empty instead of attempting to clear it.
    if (typeof body.timezone === "string" && body.timezone.trim() !== "") {
      updates.timezone = body.timezone.trim();
    }
  }

  if (body.address !== undefined) {
    updates.address =
      body.address === null || body.address === "" ? null : typeof body.address === "string" ? body.address : null;
  }

  await locationsRepo.update(id, updates);
  const updated = await locationsRepo.getById(id);
  return NextResponse.json(jsonSuccess(updated ?? location, requestId));
}
