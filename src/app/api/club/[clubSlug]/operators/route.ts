import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { resolveClubApprover, statusForServiceCode } from "@/lib/club-route";
import { createPinOperator } from "@/services/members.service";
import { listOperators } from "@/services/devices.service";

/**
 * GET  /api/club/[clubSlug]/operators → operatori PIN del locale (approver)
 * POST /api/club/[clubSlug]/operators → crea operatore PIN { name, role, pin } (approver)
 */

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;
  const operators = await listOperators(ctx.tenant.id);
  return NextResponse.json(jsonSuccess({ operators }, ctx.requestId));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubSlug: string }> }
) {
  const { clubSlug } = await params;
  const resolved = await resolveClubApprover(request, clubSlug);
  if ("error" in resolved) return resolved.error;
  const { ctx } = resolved;

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    role?: string;
    pin?: string;
    scopeType?: "ALL" | "LIMITED";
    scopeLocationIds?: string[];
  } | null;
  if (!body?.name || !body?.role || !body?.pin) {
    return NextResponse.json(
      jsonErrorStructured("BAD_REQUEST", "name, role e pin obbligatori", ctx.requestId),
      { status: 400 }
    );
  }
  // SC5: scope opzionale (default ALL). Il service valida via resolveScopeForWrite
  // (LIMITED richiede locationIds appartenenti al tenant).
  const result = await createPinOperator({
    tenantId: ctx.tenant.id,
    name: body.name,
    role: body.role,
    pin: body.pin,
    actorUserId: ctx.userId,
    actorRole: ctx.membership.role,
    scopeType: body.scopeType,
    scopeLocationIds: body.scopeLocationIds,
  });
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, ctx.requestId),
      { status: statusForServiceCode(result.code) }
    );
  }
  return NextResponse.json(jsonSuccess({ userId: result.userId }, ctx.requestId));
}
