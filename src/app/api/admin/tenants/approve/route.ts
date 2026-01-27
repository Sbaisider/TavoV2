// src/app/api/admin/tenants/approve/route.ts
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { tenants, users, userTenants, auditLogs } from "@/db/schema";
import { and, eq } from "drizzle-orm";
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

  if (!tenantId) {
    return NextResponse.json(
      { ok: false, error: "MISSING_TENANT_ID" },
      { status: 400 }
    );
  }

  // utente admin che sta facendo l'azione (già filtrato dal middleware, qui serve per log)
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const sessionUser = token ? await decodeSessionToken(token) : null;
  const adminId = sessionUser?.id ?? null;
  const ip = getClientIp(req);

  // 1) carica il tenant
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

  // 2) aggiorna stato tenant → approved
  await db
    .update(tenants)
    .set({
      status: "approved",
    })
    .where(eq(tenants.id, tenantId));

  // 3) se c'è un owner, verifica email e crea membership base
  if (tenantRow.ownerUserId) {
    const ownerId = tenantRow.ownerUserId;

    await db
      .update(users)
      .set({
        emailVerifiedAt: new Date(),
      })
      .where(eq(users.id, ownerId));

    const existing = await db
      .select()
      .from(userTenants)
      .where(
        and(
          eq(userTenants.userId, ownerId),
          eq(userTenants.tenantId, tenantId)
        )
      )
      .limit(1);

    if (existing.length === 0) {
      await db.insert(userTenants).values({
        userId: ownerId,
        tenantId: tenantId,
      });
    }
  }

  // 4) AUDIT LOG
  await db.insert(auditLogs).values({
    userId: adminId,
    action: "TENANT_APPROVE",
    ip,
    targetTenantId: tenantId,
    details: `Tenant "${tenantRow.name}" approvato`,
  });

  // TODO: qui puoi richiamare sendMail per notificare il locale

  return NextResponse.json({ ok: true });
}
