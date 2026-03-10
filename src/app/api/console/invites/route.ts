import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireAuth } from "@/lib/auth";
import { requireTenantRole } from "@/lib/rbac";
import { createInvite } from "@/services/invites.service";

const INVITER_ROLES = ["owner", "manager"] as const;

/**
 * POST /api/console/invites — owner/manager in a tenant.
 * Body: { tenantId, email, role }. Returns invite link (email sending stubbed/logged).
 */
export async function POST(request: NextRequest) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireAuth(request);
  if (!auth.session) {
    return NextResponse.json(
      jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId),
      { status: 401 }
    );
  }
  let body: { tenantId?: string; email?: string; role?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "Corpo JSON non valido", requestId),
      { status: 400 }
    );
  }
  const tenantId = body.tenantId?.trim();
  if (!tenantId) {
    return NextResponse.json(
      jsonErrorStructured("VALIDATION_ERROR", "tenantId richiesto", requestId),
      { status: 400 }
    );
  }
  const ctx = await requireTenantRole(tenantId, auth.session, INVITER_ROLES);
  if (!ctx) {
    return NextResponse.json(
      jsonErrorStructured("FORBIDDEN", "Ruolo insufficiente per questo tenant", requestId),
      { status: 403 }
    );
  }
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;
  const result = await createInvite(
    {
      tenantId,
      email: body.email ?? "",
      role: body.role ?? "staff",
      createdByUserId: auth.session.uid,
    },
    baseUrl
  );
  if (!result.ok) {
    return NextResponse.json(
      jsonErrorStructured(result.code, result.message, requestId),
      { status: 400 }
    );
  }
  if (process.env.NODE_ENV !== "production") {
    console.log("[invites] created (stub email)", { inviteLink: result.inviteLink });
  }
  return NextResponse.json(
    jsonSuccess(
      { id: result.id, inviteLink: result.inviteLink },
      requestId
    )
  );
}
