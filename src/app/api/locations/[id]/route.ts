import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as locationsRepo from "@/repos/locations.repo";

const ALLOWED_ROLES = ["owner", "admin", "manager"] as const;

/** GET /api/locations/:id — get a single location (any member can view). */
export const GET = withTenantRoute<{ id: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await locationsRepo.getById(params.id))?.tenantId ?? null,
  },
  async (_request, ctx) => {
    const location = await locationsRepo.getById(ctx.params.id);
    if (!location) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Sede non trovata", ctx.requestId),
        { status: 404 }
      );
    }

    return NextResponse.json(jsonSuccess(location, ctx.requestId));
  }
);

/** PATCH /api/locations/:id — update a location (owner/admin/manager). */
export const PATCH = withTenantRoute<{ id: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await locationsRepo.getById(params.id))?.tenantId ?? null,
    roles: ALLOWED_ROLES,
    roleMessage: "Solo owner, admin o manager possono modificare sedi",
  },
  async (request, ctx) => {
    const { id } = ctx.params;
    const location = await locationsRepo.getById(id);
    if (!location) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Sede non trovata", ctx.requestId),
        { status: 404 }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId),
        { status: 400 }
      );
    }

    const updates: locationsRepo.UpdateLocation = { updatedAt: new Date().toISOString() };

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 120) {
        return NextResponse.json(
          jsonErrorStructured("BAD_REQUEST", "Il nome deve essere tra 2 e 120 caratteri", ctx.requestId),
          { status: 400 }
        );
      }
      const existingName = await locationsRepo.findByNameAndTenantId(ctx.tenant.id, name);
      if (existingName && existingName.id !== id) {
        return NextResponse.json(
          jsonErrorStructured("DUPLICATE_NAME", "Una sede con questo nome esiste già", ctx.requestId),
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
        const existingSlug = await locationsRepo.findBySlugAndTenantId(ctx.tenant.id, slug);
        if (existingSlug && existingSlug.id !== id) {
          return NextResponse.json(
            jsonErrorStructured("DUPLICATE_SLUG", "Una sede con questo slug esiste già", ctx.requestId),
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
    return NextResponse.json(jsonSuccess(updated ?? location, ctx.requestId));
  }
);
