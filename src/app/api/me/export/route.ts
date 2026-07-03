/**
 * GET /api/me/export
 * Esporta i dati personali dell'utente in formato JSON (download).
 * Best-effort GDPR: include profilo, memberships, oauth accounts collegati.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireFreshAuth } from "@/lib/auth-guards";
import * as usersRepo from "@/repos/users.repo";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as oauthAccountsRepo from "@/repos/oauthAccounts.repo";
import { recordAuthEvent } from "@/repos/auditLog.repo";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const session = auth.session;

  const user = await usersRepo.findById(session.uid);
  if (!user) {
    return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
  }

  const memberships = await userTenantsRepo.findAllByUserId(user.id);
  const membershipsExpanded = await Promise.all(
    memberships.map(async (m) => {
      const tenant = await tenantsRepo.findById(m.tenantId);
      return {
        tenantId: m.tenantId,
        tenantName: tenant?.name ?? null,
        tenantSlug: tenant?.slug ?? null,
        tenantType: tenant?.type ?? null,
        role: m.role,
        scopeType: m.scopeType,
        createdAt: m.createdAt,
        revokedAt: m.revokedAt,
      };
    })
  );

  const oauthAccounts = await oauthAccountsRepo.findByUser(user.id);

  const payload = {
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      phone: user.phone,
      createdAt: user.createdAt,
      emailVerifiedAt: user.emailVerifiedAt,
      totpEnabled: user.totpEnabled,
      lastLoginAt: user.lastLoginAt,
    },
    memberships: membershipsExpanded,
    oauthAccounts: oauthAccounts.map((a) => ({
      provider: a.provider,
      email: a.email,
      createdAt: a.createdAt,
      lastUsedAt: a.lastUsedAt,
    })),
  };

  await recordAuthEvent(user.id, "auth.account_exported");

  const filename = `tavo-export-${user.id}-${Date.now()}.json`;
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
