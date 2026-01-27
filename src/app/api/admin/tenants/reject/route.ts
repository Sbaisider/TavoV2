// src/app/api/admin/tenants/reject/route.ts
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { tenants, auditLogs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { decodeSessionToken, SESSION_COOKIE } from "@/lib/auth";

function getClientIp(req: NextRequest): string {
  const xfwd = req.headers.get("x-forwarded-for");
  if (xfwd) {
    const first = xfwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const xreal = req.headers.get("x-real-ip");
  if (xreal) return xreal;
  // @ts-ignore
  if ((req as any).ip) return String((req as any).ip);
  return "unknown";
}

export async function POST(req: NextRequest) {
  let body: any;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const rawId = body?.tenantId;
  const tenantId = typeof rawId === "string" ? rawId.trim() : "";

  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";

  if (!tenantId) {
    return NextResponse.json(
      { ok: false, error: "MISSING_TENANT_ID" },
      { status: 400 }
    );
  }

  // utente admin per log
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const sessionUser = token ? await decodeSessionToken(token) : null;
  const adminId = sessionUser?.id ?? null;
  const ip = getClientIp(req);

  // 1) carica tenant
  const [tenantRow] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  if (!tenantRow) {
    return NextResponse.json(
      { ok: false, error: "TENANT_NOT_FOUND" },
      { status: 404 }
    );
  }

  // 2) aggiorna stato → rejected
  await db
    .update(tenants)
    .set({
      status: "rejected",
    })
    .where(eq(tenants.id, tenantId));

  // 3) AUDIT LOG
  await db.insert(auditLogs).values({
    userId: adminId,
    action: "TENANT_REJECT",
    ip,
    targetTenantId: tenantId,
    details: reason
      ? `Tenant "${tenantRow.name}" rifiutato. Motivo: ${reason}`
      : `Tenant "${tenantRow.name}" rifiutato (nessun motivo specificato)`,
  });

  // TODO: qui puoi richiamare sendMail per notificare il rifiuto

  return NextResponse.json({ ok: true });
}
