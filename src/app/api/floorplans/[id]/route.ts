import { NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { withTenantRoute } from "@/modules/core/tenancy/with-tenant-route";
import { requireAdmin } from "@/lib/admin-guard";
import * as floorplansRepo from "@/repos/floorplans.repo";

/** GET /api/floorplans/:id — get a single floorplan (any member can view). */
export const GET = withTenantRoute<{ id: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await floorplansRepo.getById(params.id))?.tenantId ?? null,
  },
  async (_request, ctx) => {
    const floorplan = await floorplansRepo.getById(ctx.params.id);
    if (!floorplan) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Piantina non trovata", ctx.requestId),
        { status: 404 }
      );
    }

    return NextResponse.json(jsonSuccess(floorplan, ctx.requestId));
  }
);

/** PATCH /api/floorplans/:id — update a floorplan (owner/admin/manager). */
export const PATCH = withTenantRoute<{ id: string }>(
  {
    tenantFrom: "resolver",
    tenantResolver: async (_request, params) =>
      (await floorplansRepo.getById(params.id))?.tenantId ?? null,
  },
  async (request, ctx) => {
    const { id } = ctx.params;
    const floorplan = await floorplansRepo.getById(id);
    if (!floorplan) {
      return NextResponse.json(
        jsonErrorStructured("NOT_FOUND", "Piantina non trovata", ctx.requestId),
        { status: 404 }
      );
    }

    const admin = await requireAdmin(ctx.session);
    if (!admin.allowed) {
      return NextResponse.json(
        jsonErrorStructured(
          "FORBIDDEN",
          "Solo platform admin possono modificare piantine",
          ctx.requestId
        ),
        { status: admin.status }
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

    const updates: floorplansRepo.UpdateFloorplan = { updatedAt: new Date().toISOString() };

    if (body.name !== undefined && typeof body.name === "string") {
      updates.name = body.name.trim();
    }
    if (body.version !== undefined && typeof body.version === "string") {
      updates.version = body.version.trim() || floorplan.version;
    }
    if (body.width !== undefined) {
      const w = Number(body.width);
      if (Number.isFinite(w) && w >= 1 && w <= 10000) updates.width = Math.round(w);
    }
    if (body.height !== undefined) {
      const h = Number(body.height);
      if (Number.isFinite(h) && h >= 1 && h <= 10000) updates.height = Math.round(h);
    }
    if (body.backgroundImage !== undefined) {
      updates.backgroundImage =
        body.backgroundImage === null || body.backgroundImage === ""
          ? null
          : typeof body.backgroundImage === "string"
            ? body.backgroundImage.trim() || null
            : null;
    }
    if (body.isActive !== undefined) {
      updates.isActive = Boolean(body.isActive);
    }

    await floorplansRepo.update(id, updates);
    const updated = await floorplansRepo.getById(id);
    return NextResponse.json(jsonSuccess(updated ?? floorplan, ctx.requestId));
  }
);
