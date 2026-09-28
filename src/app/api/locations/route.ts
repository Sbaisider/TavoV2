import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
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
export const GET = withTenantRoute({ tenantFrom: "query" }, async (_request, ctx) => {
  const list = await locationsRepo.listByTenantId(ctx.tenant.id);
  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});

/** POST /api/locations — create a location (owner/admin/manager). */
export const POST = withTenantRoute(
  {
    tenantFrom: "body",
    roles: ALLOWED_ROLES,
    roleMessage: "Solo owner, admin o manager possono creare sedi",
  },
  async (request, ctx) => {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Invalid JSON body", ctx.requestId),
        { status: 400 }
      );
    }

    const { name, slug, kind } = body;
    if (typeof name !== "string") {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "tenantId and name are required", ctx.requestId),
        { status: 400 }
      );
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Il nome deve essere tra 2 e 120 caratteri", ctx.requestId),
        { status: 400 }
      );
    }

    // TS-1.1 (G-02): limite di piano sulle sedi. Assente/null = illimitato.
    const currentLocations = await locationsRepo.listByTenantId(ctx.tenant.id);
    const limitCheck = await checkLimit(ctx.tenant.id, "locations.max", currentLocations.length);
    if (!limitCheck.ok) {
      return NextResponse.json(
        jsonErrorStructured(limitCheck.code, "Limite di sedi del piano raggiunto", ctx.requestId),
        { status: limitCheck.httpStatus }
      );
    }

    const existingName = await locationsRepo.findByNameAndTenantId(ctx.tenant.id, trimmedName);
    if (existingName) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_NAME", "Una sede con questo nome esiste già", ctx.requestId),
        { status: 409 }
      );
    }

    const finalSlug =
      typeof slug === "string" && slug.trim()
        ? slug.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-_]/g, "")
        : slugFromName(trimmedName);
    if (!finalSlug) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Impossibile generare uno slug dal nome", ctx.requestId),
        { status: 400 }
      );
    }

    const existingSlug = await locationsRepo.findBySlugAndTenantId(ctx.tenant.id, finalSlug);
    if (existingSlug) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_SLUG", "Una sede con questo slug esiste già", ctx.requestId),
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
        tenantId: ctx.tenant.id,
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
          jsonErrorStructured("DUPLICATE", "Una sede con questo nome o slug esiste già", ctx.requestId),
          { status: 409 }
        );
      }
      throw err;
    }

    const location = await locationsRepo.getById(id);
    return NextResponse.json(
      jsonSuccess(location ?? { id, tenantId: ctx.tenant.id, name: trimmedName, slug: finalSlug, kind: kindVal, isActive: true, createdAt: now, updatedAt: now }, ctx.requestId)
    );
  }
);
