import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import * as formatsRepo from "@/repos/formats.repo";

const ALLOWED_ROLES = ["owner", "admin", "manager"] as const;

/** GET /api/formats?tenantId=... — list formats for the club (any member can view). */
export const GET = withTenantRoute({ tenantFrom: "query" }, async (_request, ctx) => {
  const list = await formatsRepo.listByTenantId(ctx.tenant.id);
  return NextResponse.json(jsonSuccess(list, ctx.requestId));
});

/** POST /api/formats — create a format (owner/admin/manager). */
export const POST = withTenantRoute(
  {
    tenantFrom: "body",
    roles: ALLOWED_ROLES,
    roleMessage: "Solo owner, admin o manager possono creare format",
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

    const { name, description } = body;
    if (typeof name !== "string") {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "tenantId and name are required", ctx.requestId),
        { status: 400 }
      );
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      return NextResponse.json(
        jsonErrorStructured("BAD_REQUEST", "Il nome del format deve essere tra 2 e 80 caratteri", ctx.requestId),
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
        jsonErrorStructured("BAD_REQUEST", `La descrizione non può superare ${MAX_DESCRIPTION_LENGTH} caratteri`, ctx.requestId),
        { status: 400 }
      );
    }

    const existing = await formatsRepo.findByNameAndTenantId(ctx.tenant.id, trimmedName);
    if (existing) {
      return NextResponse.json(
        jsonErrorStructured("DUPLICATE_FORMAT_NAME", "Un format con questo nome esiste già", ctx.requestId),
        { status: 409 }
      );
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      await formatsRepo.create({
        id,
        tenantId: ctx.tenant.id,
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
          jsonErrorStructured("DUPLICATE_FORMAT_NAME", "Un format con questo nome esiste già", ctx.requestId),
          { status: 409 }
        );
      }
      throw err;
    }
    return NextResponse.json(
      jsonSuccess({ id, tenantId: ctx.tenant.id, name: trimmedName, description: desc, createdAt: now }, ctx.requestId)
    );
  }
);
