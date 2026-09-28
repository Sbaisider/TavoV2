import "server-only";
import { db, sqliteDb, dbPathForLogging } from "@/db";
import { randomUUID } from "crypto";
import { accessRequests, memberships } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { sendAffiliationRejectionEmail, sendAffiliationApprovalEmail } from "@/lib/mailer";
import * as usersRepo from "@/repos/users.repo";
import * as platformAdminsRepo from "@/repos/platformAdmins.repo";
import { isAssignableClubRole, canApproveRequests, canManageTargetRole } from "@/lib/session";
import { createNotification, channelEnabled } from "@/services/notifications.service";

const MAX_PENDING_PER_USER = 3;
const APPROVER_ROLES = ["owner", "admin", "manager"] as const;

export type AffiliatePayload = {
  clubName: string;
  city?: string;
  address?: string;
  instagram?: string;
  contactPhone?: string;
  noteFromUser?: string;
};

export type JoinPayload = {
  targetTenantId: string;
  requestedRole: string;
  requestedScopeJson?: string | null;
};

function now(): string {
  return new Date().toISOString();
}

export async function createAffiliateRequest(
  userId: string,
  payload: AffiliatePayload
): Promise<{ id: string } | { error: string }> {
  const clubName = payload.clubName?.trim();
  if (!clubName) {
    return { error: "Club name is required" };
  }

  // Block if user already has any PENDING or APPROVED AFFILIATE_CLUB request (allow new only after REJECTED)
  const active = await db.query.accessRequests.findFirst({
    where: and(
      eq(accessRequests.requestedByUserId, userId),
      eq(accessRequests.type, "AFFILIATE_CLUB"),
      sql`${accessRequests.status} IN ('PENDING', 'APPROVED')`
    ),
    columns: { id: true, status: true },
  });
  if (active) {
    return active.status === "PENDING"
      ? { error: "You already have a pending affiliation request. Wait for it to be reviewed." }
      : { error: "Your affiliation was already approved. You cannot submit another request." };
  }

  const id = randomUUID();
  await db.insert(accessRequests).values({
    id,
    type: "AFFILIATE_CLUB",
    status: "PENDING",
    requestedByUserId: userId,
    targetTenantId: null,
    requestedRole: null,
    requestedScopeJson: null,
    clubName,
    city: payload.city?.trim() || null,
    address: payload.address?.trim() || null,
    instagram: payload.instagram?.trim() || null,
    contactPhone: payload.contactPhone?.trim() || null,
    noteFromUser: payload.noteFromUser?.trim() || null,
    noteFromAdmin: null,
    createdAt: now(),
    reviewedAt: null,
    reviewedByUserId: null,
  });
  return { id };
}

export async function createJoinRequest(
  userId: string,
  payload: JoinPayload
): Promise<{ id: string } | { error: string }> {
  const { targetTenantId, requestedRole } = payload;
  if (!targetTenantId?.trim() || !requestedRole?.trim()) {
    return { error: "Target club and role are required" };
  }
  // TS-0.1: il ruolo richiesto deve essere un ruolo di club assegnabile e non
  // privilegiato. owner e admin non si chiedono in self-service: si ottengono
  // solo tramite invito di un owner (canManageTargetRole in members.service).
  const requestedRoleClean = requestedRole.trim();
  if (!isAssignableClubRole(requestedRoleClean) || requestedRoleClean === "owner" || requestedRoleClean === "admin") {
    return { error: "Invalid requested role" };
  }

  const pendingCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(accessRequests)
    .where(
      and(
        eq(accessRequests.requestedByUserId, userId),
        eq(accessRequests.status, "PENDING")
      )
    );
  if (Number(pendingCount[0]?.count ?? 0) >= MAX_PENDING_PER_USER) {
    return { error: "Maximum pending requests reached. Wait for existing requests to be reviewed." };
  }

  const existing = await db.query.accessRequests.findFirst({
    where: and(
      eq(accessRequests.requestedByUserId, userId),
      eq(accessRequests.type, "JOIN_CLUB"),
      eq(accessRequests.status, "PENDING"),
      eq(accessRequests.targetTenantId, targetTenantId)
    ),
    columns: { id: true },
  });
  if (existing) {
    return { error: "You already have a pending join request for this club." };
  }

  const id = randomUUID();
  await db.insert(accessRequests).values({
    id,
    type: "JOIN_CLUB",
    status: "PENDING",
    requestedByUserId: userId,
    targetTenantId,
    requestedRole: requestedRoleClean,
    requestedScopeJson: payload.requestedScopeJson ?? null,
    clubName: null,
    city: null,
    address: null,
    instagram: null,
    contactPhone: null,
    noteFromUser: null,
    noteFromAdmin: null,
    createdAt: now(),
    reviewedAt: null,
    reviewedByUserId: null,
  });
  return { id };
}

export async function approveRequest(
  staffUserId: string,
  requestId: string
): Promise<{ ok: true } | { error: string }> {
  if (process.env.NODE_ENV !== "production") {
    console.log("[approveRequest] called with requestId:", requestId);
  }
  // Load request using the same connection we will write with (sqliteDb) to avoid cross-connection mismatch
  const rawRow = sqliteDb.prepare(
    `SELECT id, type, status, requested_by_user_id as requestedByUserId, target_tenant_id as targetTenantId,
     requested_role as requestedRole, requested_scope_json as requestedScopeJson, club_name as clubName
     FROM access_requests WHERE id = ?`
  ).get(requestId) as {
    id: string;
    type: string;
    status: string;
    requestedByUserId: string;
    targetTenantId: string | null;
    requestedRole: string | null;
    requestedScopeJson: string | null;
    clubName: string | null;
  } | undefined;
  if (!rawRow) return { error: "Request not found" };
  const req = rawRow;
  if (process.env.NODE_ENV !== "production") {
    console.log("[approveRequest] loaded row:", { id: req.id, type: req.type, status: req.status, targetTenantId: req.targetTenantId });
  }
  if (req.status !== "PENDING") return { error: "Request is not pending" };

  const ts = now();

  if (req.type === "JOIN_CLUB") {
    if (!req.targetTenantId) return { error: "Invalid join request: no target tenant" };

    // TS-0.1 anti-escalation: l'approver deve avere un ruolo approver sul tenant
    // DELLA RICHIESTA (mai cross-tenant) e poter gestire il ruolo richiesto.
    const approverMembership = await db.query.memberships.findFirst({
      where: and(
        eq(memberships.tenantId, req.targetTenantId),
        eq(memberships.userId, staffUserId),
        sql`${memberships.revokedAt} IS NULL`
      ),
      columns: { role: true },
    });
    if (!approverMembership || !canApproveRequests(approverMembership.role)) {
      return { error: "Not authorized to approve requests for this club" };
    }
    const role = (req.requestedRole ?? "").trim() || "staff";
    if (!isAssignableClubRole(role)) {
      return { error: "Invalid requested role" };
    }
    if (!canManageTargetRole(approverMembership.role, role)) {
      return { error: "Not authorized to assign this role" };
    }

    const existingMembership = await db.query.memberships.findFirst({
      where: and(
        eq(memberships.tenantId, req.targetTenantId),
        eq(memberships.userId, req.requestedByUserId),
        sql`${memberships.revokedAt} IS NULL`
      ),
      columns: { id: true },
    });
    if (existingMembership) {
      return { error: "User is already a member of this club" };
    }
    const membershipId = randomUUID();
    // Lo scope richiesto si rispetta: con un elenco di sedi la membership nasce
    // LIMITED, altrimenti ALL (prima veniva sempre forzato ALL).
    const scopeType = req.requestedScopeJson ? "LIMITED" : "ALL";
    try {
      sqliteDb.transaction(() => {
        sqliteDb.prepare(
          `INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, scope_location_ids_json, created_at, revoked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(membershipId, req.targetTenantId, req.requestedByUserId, role, scopeType, req.requestedScopeJson ?? null, ts, null);
        sqliteDb.prepare(
          `UPDATE access_requests SET status = ?, reviewed_at = ?, reviewed_by_user_id = ? WHERE id = ?`
        ).run("APPROVED", ts, staffUserId, requestId);
        sqliteDb.prepare(
          `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(randomUUID(), req.targetTenantId, staffUserId, "access_request.approved", "access_request", requestId, JSON.stringify({ type: "JOIN_CLUB" }), ts);
      })();
    } catch (txErr) {
      console.error("[approveRequest] JOIN_CLUB transaction failed:", txErr);
      throw txErr;
    }
    return { ok: true };
  }

  if (req.type === "AFFILIATE_CLUB") {
    // TS-0.1: un'affiliazione crea un nuovo tenant con un owner → la approva
    // solo il platform admin (mai un approver di un altro tenant).
    const approverIsPlatformAdmin = await platformAdminsRepo.isPlatformAdmin(staffUserId);
    if (!approverIsPlatformAdmin) {
      return { error: "Only the platform admin can approve affiliation requests" };
    }

    const clubName = req.clubName || "New Club";

    if (process.env.NODE_ENV !== "production") {
      console.log("[approveRequest] AFFILIATE_CLUB writes using sqliteDb, path:", dbPathForLogging);
    }

    // Idempotency: if request already has a tenant (e.g. from a previous partial run), skip creation and only ensure membership + status
    if (req.targetTenantId) {
      if (process.env.NODE_ENV !== "production") {
        console.log("[approveRequest] AFFILIATE_CLUB idempotency branch (targetTenantId already set)", req.targetTenantId);
      }
      const existingMembership = sqliteDb.prepare(
        `SELECT id FROM memberships WHERE tenant_id = ? AND user_id = ? AND revoked_at IS NULL`
      ).get(req.targetTenantId, req.requestedByUserId) as { id: string } | undefined;
      try {
        sqliteDb.transaction(() => {
          if (!existingMembership) {
            sqliteDb.prepare(
              `INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, scope_location_ids_json, created_at, revoked_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(randomUUID(), req.targetTenantId, req.requestedByUserId, "owner", "ALL", null, ts, null);
          }
          sqliteDb.prepare(
            `UPDATE access_requests SET status = ?, reviewed_at = ?, reviewed_by_user_id = ? WHERE id = ?`
          ).run("APPROVED", ts, staffUserId, requestId);
        })();
      } catch (txErr) {
        console.error("[approveRequest] AFFILIATE_CLUB idempotency transaction failed:", txErr);
        throw txErr;
      }
      return { ok: true };
    }

    if (process.env.NODE_ENV !== "production") {
      console.log("[approveRequest] AFFILIATE_CLUB main branch entered (targetTenantId=null, will create tenant)");
    }

    const tenantId = randomUUID();
    const locationId = randomUUID();
    const profileId = randomUUID();
    const membershipId = randomUUID();
    if (process.env.NODE_ENV !== "production") {
      console.log("[approveRequest] Generated ids:", { tenantId, locationId, profileId, membershipId });
    }
    const slugBase = clubName.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    let slug = slugBase;
    let suffix = 0;
    while (true) {
      const existingTenant = sqliteDb.prepare("SELECT id FROM tenants WHERE slug = ?").get(slug) as { id: string } | undefined;
      const existingProfile = sqliteDb.prepare("SELECT id FROM public_club_profiles WHERE slug = ?").get(slug) as { id: string } | undefined;
      if (!existingTenant && !existingProfile) break;
      suffix += 1;
      slug = `${slugBase}-${suffix}`;
    }

    try {
      sqliteDb.transaction(() => {
        if (process.env.NODE_ENV !== "production") {
          console.log("[approveRequest] AFFILIATE_CLUB transaction callback entered");
        }
        // Re-read request as first statement in this transaction so we use the same connection for UPDATE
        const txRow = sqliteDb.prepare(
          `SELECT id, status, club_name, requested_by_user_id FROM access_requests WHERE id = ?`
        ).get(requestId) as { id: string; status: string; club_name: string | null; requested_by_user_id: string } | undefined;
        if (!txRow || txRow.status !== "PENDING") {
          throw new Error(txRow ? "Request is not pending" : "Request not found in transaction");
        }
        const updateWhereId = txRow.id;
        const txClubName = txRow.club_name || "New Club";
        const txRequestedByUserId = txRow.requested_by_user_id;

        if (process.env.NODE_ENV !== "production") {
          console.log("[approveRequest] AFFILIATE_CLUB tx:", { requestId, updateWhereId, requestedByUserId: txRequestedByUserId, tenantId });
        }

        let r: { changes: number; lastInsertRowid: number | bigint };
        // TS-1.1: il tenant nasce già entitled — piano pilot e moduli core+club attivi.
        r = sqliteDb.prepare(
          `INSERT INTO tenants (id, name, slug, type, status, plan, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(tenantId, txClubName, slug, "club", "active", "pilot", ts) as { changes: number; lastInsertRowid: number | bigint };
        if (process.env.NODE_ENV !== "production") console.log("[approveRequest] 1. INSERT tenants -> result.changes =", r.changes);
        if (r.changes !== 1) throw new Error(`INSERT tenants failed: changes=${r.changes}`);

        r = sqliteDb.prepare(
          `INSERT INTO locations (id, tenant_id, name, timezone, address, settings_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(locationId, tenantId, "Main", "Europe/Rome", null, null, ts) as { changes: number; lastInsertRowid: number | bigint };
        if (process.env.NODE_ENV !== "production") console.log("[approveRequest] 2. INSERT locations -> result.changes =", r.changes);
        if (r.changes !== 1) throw new Error(`INSERT locations failed: changes=${r.changes}`);

        r = sqliteDb.prepare(
          `INSERT INTO memberships (id, tenant_id, user_id, role, scope_type, scope_location_ids_json, created_at, revoked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(membershipId, tenantId, txRequestedByUserId, "owner", "ALL", null, ts, null) as { changes: number; lastInsertRowid: number | bigint };
        if (process.env.NODE_ENV !== "production") console.log("[approveRequest] 3. INSERT memberships -> result.changes =", r.changes);
        if (r.changes !== 1) throw new Error(`INSERT memberships failed: changes=${r.changes}`);

        for (const moduleKey of ["core", "club"]) {
          r = sqliteDb.prepare(
            `INSERT INTO tenant_modules (id, tenant_id, module_key, status, activated_at, source, created_at, updated_at)
             VALUES (?, ?, ?, 'active', ?, 'manual', ?, ?)`
          ).run(`tm-${moduleKey}-${tenantId}`, tenantId, moduleKey, ts, ts, ts) as { changes: number; lastInsertRowid: number | bigint };
          if (r.changes !== 1) throw new Error(`INSERT tenant_modules(${moduleKey}) failed: changes=${r.changes}`);
        }

        r = sqliteDb.prepare(
          `INSERT INTO public_club_profiles (id, tenant_id, slug, display_name, logo_asset_id, is_published, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(profileId, tenantId, slug, txClubName, null, 1, ts) as { changes: number; lastInsertRowid: number | bigint };
        if (process.env.NODE_ENV !== "production") console.log("[approveRequest] 4. INSERT public_club_profiles -> result.changes =", r.changes);
        if (r.changes !== 1) throw new Error(`INSERT public_club_profiles failed: changes=${r.changes}`);

        r = sqliteDb.prepare(
          `UPDATE access_requests SET status = ?, reviewed_at = ?, reviewed_by_user_id = ?, target_tenant_id = ? WHERE id = ?`
        ).run("APPROVED", ts, staffUserId, tenantId, updateWhereId) as { changes: number; lastInsertRowid: number | bigint };
        if (process.env.NODE_ENV !== "production") {
          console.log("[approveRequest] 5. UPDATE access_requests SET status=APPROVED, reviewed_at, reviewed_by_user_id, target_tenant_id WHERE id =", updateWhereId, "-> result.changes =", r.changes);
        }
        if (r.changes !== 1) {
          throw new Error(`UPDATE access_requests failed: changes=${r.changes} (expected 1) for id=${updateWhereId}`);
        }

        // Verify on same connection before commit
        const insideTx = sqliteDb.prepare(
          "SELECT status, reviewed_at, target_tenant_id FROM access_requests WHERE id = ?"
        ).get(updateWhereId) as { status: string; reviewed_at: string | null; target_tenant_id: string | null } | undefined;
        if (!insideTx || insideTx.status !== "APPROVED" || !insideTx.reviewed_at || !insideTx.target_tenant_id) {
          throw new Error(`Verification inside transaction failed: ${JSON.stringify(insideTx)}`);
        }

        r = sqliteDb.prepare(
          `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(randomUUID(), null, staffUserId, "access_request.approved", "access_request", requestId, JSON.stringify({ type: "AFFILIATE_CLUB", newTenantId: tenantId }), ts) as { changes: number; lastInsertRowid: number | bigint };
        if (process.env.NODE_ENV !== "production") console.log("[approveRequest] 6. INSERT audit_log -> result.changes =", r.changes);

        if (process.env.NODE_ENV !== "production") {
          console.log("[approveRequest] AFFILIATE_CLUB transaction callback finishing (commit will run next)");
        }
      })();
    } catch (txErr) {
      console.error("[approveRequest] AFFILIATE_CLUB transaction failed:", txErr);
      throw txErr;
    }

    if (process.env.NODE_ENV !== "production") {
      console.log("[approveRequest] Transaction completed (no throw). Running post-tx verification SELECT.");
    }

    // Post-transaction verification on same connection: must see our writes
    const afterRow = sqliteDb.prepare(
      "SELECT id, status, reviewed_at, reviewed_by_user_id, target_tenant_id FROM access_requests WHERE id = ?"
    ).get(requestId) as { id: string; status: string; reviewed_at: string | null; reviewed_by_user_id: string | null; target_tenant_id: string | null } | undefined;
    if (!afterRow || afterRow.status !== "APPROVED" || !afterRow.reviewed_at || !afterRow.reviewed_by_user_id || !afterRow.target_tenant_id) {
      const msg = `Post-tx verification failed: access_requests row not APPROVED. ${JSON.stringify(afterRow)}`;
      console.error("[approveRequest]", msg);
      return { error: msg };
    }
    const membershipRow = sqliteDb.prepare(
      "SELECT id, tenant_id, user_id, role FROM memberships WHERE tenant_id = ? AND user_id = ? AND revoked_at IS NULL"
    ).get(afterRow.target_tenant_id, req.requestedByUserId) as { id: string; tenant_id: string; user_id: string; role: string } | undefined;
    if (!membershipRow || membershipRow.role !== "owner") {
      const msg = `Post-tx verification failed: no owner membership for tenant=${afterRow.target_tenant_id} user=${req.requestedByUserId}. ${JSON.stringify(membershipRow)}`;
      console.error("[approveRequest]", msg);
      return { error: msg };
    }

    // In-app notification for the requesting user (approval). createNotification
    // scrive la riga in-app e, se il canale push è abilitato nelle preferenze,
    // invia anche il web push (fire-and-forget). Vedi notifications.service (N1).
    const notifTitle = "Affiliazione approvata";
    const notifBody = `La tua richiesta di affiliazione${req.clubName ? ` per "${req.clubName}"` : ""} è stata approvata. Puoi ora accedere all'area del tuo locale da Tavò.`;
    createNotification({
      userId: req.requestedByUserId,
      type: "affiliation_approved",
      title: notifTitle,
      body: notifBody,
      meta: { requestId, clubName: req.clubName, tenantId: afterRow.target_tenant_id },
      url: "/app",
    });

    // Email di conferma approvazione al richiedente — fire-and-forget e solo se
    // il canale email è abilitato per la categoria (N1: salta canale disattivato).
    // La transazione DB è già committata: un fallimento SMTP non deve far fallire l'endpoint.
    const requesterRow = sqliteDb.prepare(
      `SELECT email, display_name AS displayName FROM users WHERE id = ?`
    ).get(req.requestedByUserId) as { email: string; displayName: string } | undefined;
    if (requesterRow?.email && channelEnabled(req.requestedByUserId, "affiliation_approved", "email")) {
      sendAffiliationApprovalEmail({
        to: requesterRow.email,
        displayName: requesterRow.displayName,
        clubName: req.clubName,
      })
        .then((res) => {
          if (process.env.NODE_ENV !== "production") {
            console.log("[approveRequest] sendAffiliationApprovalEmail result:", res);
          }
        })
        .catch((err) => {
          console.error("[approveRequest] sendAffiliationApprovalEmail failed:", err);
        });
    } else {
      console.warn("[approveRequest] requester email non trovata — email approvazione NON inviata", req.requestedByUserId);
    }

    if (process.env.NODE_ENV !== "production") {
      console.log("[approveRequest] AFFILIATE_CLUB success:", { requestId: afterRow.id, target_tenant_id: afterRow.target_tenant_id, membershipId: membershipRow.id });
    }
    return { ok: true };
  }

  return { error: "Unknown request type" };
}

export async function rejectRequest(
  staffUserId: string,
  requestId: string,
  noteFromAdmin?: string
): Promise<{ ok: true; requestedByUserId: string } | { error: string }> {
  // Load with sqliteDb so we use the same connection we write to (avoid split-brain with getLatestAffiliationRequestForUser reads)
  const rawRow = sqliteDb.prepare(
    `SELECT id, status, target_tenant_id as targetTenantId, requested_by_user_id as requestedByUserId, type, club_name as clubName
     FROM access_requests WHERE id = ?`
  ).get(requestId) as {
    id: string;
    status: string;
    targetTenantId: string | null;
    requestedByUserId: string;
    type: string;
    clubName: string | null;
  } | undefined;
  if (!rawRow) return { error: "Request not found" };
  const req = rawRow;
  if (req.status !== "PENDING") return { error: "Request is not pending" };

  const ts = now();
  sqliteDb.transaction(() => {
    sqliteDb.prepare(
      `UPDATE access_requests SET status = ?, reviewed_at = ?, reviewed_by_user_id = ?, note_from_admin = ? WHERE id = ?`
    ).run("REJECTED", ts, staffUserId, noteFromAdmin?.trim() || null, requestId);
    sqliteDb.prepare(
      `INSERT INTO audit_log (id, tenant_id, actor_user_id, action, entity_type, entity_id, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(randomUUID(), req.targetTenantId ?? null, staffUserId, "access_request.rejected", "access_request", requestId, noteFromAdmin ? JSON.stringify({ noteFromAdmin }) : "{}", ts);
  })();

  // In-app notification for the requesting user (+ push se abilitato). Vedi N1.
  const title = "Richiesta di affiliazione rifiutata";
  const body = noteFromAdmin?.trim()
    ? `La tua richiesta di affiliazione${req.clubName ? ` per "${req.clubName}"` : ""} è stata rifiutata. Puoi inviare una nuova richiesta. Note: ${noteFromAdmin}`
    : `La tua richiesta di affiliazione${req.clubName ? ` per "${req.clubName}"` : ""} è stata rifiutata. Puoi inviare una nuova richiesta quando vuoi.`;
  createNotification({
    userId: req.requestedByUserId,
    type: "affiliation_rejected",
    title,
    body,
    meta: { requestId, clubName: req.clubName },
    url: "/app",
  });

  // Email: integration point (optional; send if mailer is configured) e solo se
  // il canale email è abilitato nelle preferenze utente (N1: salta canale off).
  if (channelEnabled(req.requestedByUserId, "affiliation_rejected", "email")) {
    sendAffiliationRejectionEmailIfConfigured(req.requestedByUserId, { requestId, clubName: req.clubName, noteFromAdmin }).catch((err) => {
      if (process.env.NODE_ENV !== "production") console.warn("[requests] sendAffiliationRejectionEmailIfConfigured failed:", err);
    });
  }

  return { ok: true, requestedByUserId: req.requestedByUserId };
}

/** Optional: send rejection email if SMTP configured. Non-blocking. */
async function sendAffiliationRejectionEmailIfConfigured(
  requestedByUserId: string,
  ctx: { requestId: string; clubName: string | null; noteFromAdmin?: string | null }
): Promise<void> {
  const user = await usersRepo.findById(requestedByUserId);
  if (!user?.email) return;
  await sendAffiliationRejectionEmail({
    to: user.email,
    displayName: user.displayName,
    clubName: ctx.clubName,
    noteFromAdmin: ctx.noteFromAdmin,
  });
}

export type StaffAccessRequestItem = {
  id: string;
  type: "AFFILIATE_CLUB" | "JOIN_CLUB";
  status: string;
  requestedByUserId: string;
  requestedByEmail?: string | null;
  targetTenantId: string | null;
  requestedRole: string | null;
  clubName: string | null;
  city: string | null;
  address: string | null;
  instagram: string | null;
  contactPhone: string | null;
  noteFromUser: string | null;
  createdAt: string;
};

/**
 * List PENDING access requests that this staff user can act on.
 * Only JOIN_CLUB requests targeting tenants where user has admin/manager/owner.
 * AFFILIATE_CLUB requests are platform-admin-only (listPendingAffiliationRequests).
 */
export async function listStaffAccessRequests(
  staffUserId: string
): Promise<StaffAccessRequestItem[]> {
  const myMemberships = await db
    .select({ tenantId: memberships.tenantId, role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, staffUserId),
        sql`${memberships.revokedAt} IS NULL`
      )
    );
  const approverTenantIds = myMemberships
    .filter((m) => APPROVER_ROLES.includes(m.role as (typeof APPROVER_ROLES)[number]))
    .map((m) => m.tenantId);

  const allPending = await db
    .select({
      id: accessRequests.id,
      type: accessRequests.type,
      status: accessRequests.status,
      requestedByUserId: accessRequests.requestedByUserId,
      targetTenantId: accessRequests.targetTenantId,
      requestedRole: accessRequests.requestedRole,
      clubName: accessRequests.clubName,
      city: accessRequests.city,
      address: accessRequests.address,
      instagram: accessRequests.instagram,
      contactPhone: accessRequests.contactPhone,
      noteFromUser: accessRequests.noteFromUser,
      createdAt: accessRequests.createdAt,
    })
    .from(accessRequests)
    .where(eq(accessRequests.status, "PENDING"));

  const filtered = allPending.filter((r) => {
    // TS-0.1: le AFFILIATE_CLUB non sono visibili agli approver di tenant —
    // le vede e le approva solo il platform admin (/api/admin/affiliations).
    if (r.type === "JOIN_CLUB" && r.targetTenantId) {
      return approverTenantIds.includes(r.targetTenantId);
    }
    return false;
  });

  return filtered as StaffAccessRequestItem[];
}

/** List PENDING AFFILIATE_CLUB requests (admin only). Uses sqliteDb so reads see the same DB as approveRequest writes. */
export async function listPendingAffiliationRequests(): Promise<StaffAccessRequestItem[]> {
  if (process.env.NODE_ENV !== "production") {
    console.log("[requests] listPendingAffiliationRequests using sqliteDb, path:", dbPathForLogging);
  }
  const stmt = sqliteDb.prepare(`
    SELECT
      ar.id,
      ar.type,
      ar.status,
      ar.requested_by_user_id AS requestedByUserId,
      ar.target_tenant_id AS targetTenantId,
      ar.requested_role AS requestedRole,
      ar.club_name AS clubName,
      ar.city,
      ar.address,
      ar.instagram,
      ar.contact_phone AS contactPhone,
      ar.note_from_user AS noteFromUser,
      ar.created_at AS createdAt,
      u.email AS requestedByEmail
    FROM access_requests ar
    INNER JOIN users u ON ar.requested_by_user_id = u.id
    WHERE ar.status = 'PENDING' AND ar.type = 'AFFILIATE_CLUB'
  `);
  const rows = stmt.all() as StaffAccessRequestItem[];
  if (process.env.NODE_ENV !== "production" && rows.length > 0) {
    console.log("[requests] listPendingAffiliationRequests returned", rows.length, "rows, ids:", rows.map((r) => r.id));
  }
  return rows;
}

/** Latest AFFILIATE_CLUB request for a user (for client status display). Uses sqliteDb so reads see the same DB as approveRequest writes. */
export async function getLatestAffiliationRequestForUser(
  userId: string
): Promise<{
  id: string;
  status: string;
  clubName: string | null;
  noteFromAdmin: string | null;
  createdAt: string;
} | null> {
  if (process.env.NODE_ENV !== "production") {
    console.log("[requests] getLatestAffiliationRequestForUser using sqliteDb, path:", dbPathForLogging, "userId:", userId);
  }
  const stmt = sqliteDb.prepare(`
    SELECT id, status, club_name AS clubName, note_from_admin AS noteFromAdmin, created_at AS createdAt
    FROM access_requests
    WHERE requested_by_user_id = ? AND type = 'AFFILIATE_CLUB'
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `);
  const row = stmt.get(userId) as {
    id: string;
    status: string;
    clubName: string | null;
    noteFromAdmin: string | null;
    createdAt: string;
  } | undefined;
  if (process.env.NODE_ENV !== "production") {
    console.log("[requests] getLatestAffiliationRequestForUser result:", row ? { id: row.id, status: row.status } : null);
  }
  return row ?? null;
}
