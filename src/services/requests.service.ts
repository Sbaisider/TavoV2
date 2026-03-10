import { randomUUID } from "crypto";
import { db } from "@/db";
import {
  accessRequests,
  tenants,
  locations,
  memberships,
  publicClubProfiles,
  auditLog,
  users,
} from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";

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
      eq(accessRequests.type, "AFFILIATE_CLUB"),
      eq(accessRequests.status, "PENDING"),
      eq(accessRequests.clubName, clubName)
    ),
    columns: { id: true },
  });
  if (existing) {
    return { error: "You already have a pending affiliate request for this club name." };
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
    requestedRole: requestedRole.trim(),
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
  const req = await db.query.accessRequests.findFirst({
    where: eq(accessRequests.id, requestId),
    columns: {
      id: true,
      type: true,
      status: true,
      requestedByUserId: true,
      targetTenantId: true,
      requestedRole: true,
      requestedScopeJson: true,
      clubName: true,
    },
  });
  if (!req) return { error: "Request not found" };
  if (req.status !== "PENDING") return { error: "Request is not pending" };

  const ts = now();

  if (req.type === "JOIN_CLUB") {
    if (!req.targetTenantId) return { error: "Invalid join request: no target tenant" };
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
    await db.transaction(async (tx) => {
      await tx.insert(memberships).values({
        id: randomUUID(),
        tenantId: req.targetTenantId!,
        userId: req.requestedByUserId,
        role: (req.requestedRole as "owner" | "admin" | "manager" | "staff" | "cambusa" | "pr") || "staff",
        scopeType: "ALL",
        scopeLocationIdsJson: req.requestedScopeJson ?? null,
        createdAt: ts,
        revokedAt: null,
      });
      await tx
        .update(accessRequests)
        .set({
          status: "APPROVED",
          reviewedAt: ts,
          reviewedByUserId: staffUserId,
        })
        .where(eq(accessRequests.id, requestId));
      await tx.insert(auditLog).values({
        id: randomUUID(),
        tenantId: req.targetTenantId,
        actorUserId: staffUserId,
        action: "access_request.approved",
        entityType: "access_request",
        entityId: requestId,
        metaJson: JSON.stringify({ type: "JOIN_CLUB" }),
        createdAt: ts,
      });
    });
    return { ok: true };
  }

  if (req.type === "AFFILIATE_CLUB") {
    const clubName = req.clubName || "New Club";
    await db.transaction(async (tx) => {
      const tenantId = randomUUID();
      const locationId = randomUUID();
      const profileId = randomUUID();
      const slugBase = clubName.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
      let slug = slugBase;
      let suffix = 0;
      while (true) {
        const [existingTenant, existingProfile] = await Promise.all([
          tx.query.tenants.findFirst({ where: eq(tenants.slug, slug), columns: { id: true } }),
          tx.query.publicClubProfiles.findFirst({ where: eq(publicClubProfiles.slug, slug), columns: { id: true } }),
        ]);
        if (!existingTenant && !existingProfile) break;
        suffix += 1;
        slug = `${slugBase}-${suffix}`;
      }
      await tx.insert(tenants).values({
        id: tenantId,
        name: clubName,
        slug,
        type: "club",
        status: "active",
        plan: "default",
        createdAt: ts,
      });
      await tx.insert(locations).values({
        id: locationId,
        tenantId,
        name: "Main",
        timezone: "Europe/Rome",
        address: null,
        settingsJson: null,
        createdAt: ts,
      });
      await tx.insert(memberships).values({
        id: randomUUID(),
        tenantId,
        userId: req.requestedByUserId,
        role: "owner",
        scopeType: "ALL",
        scopeLocationIdsJson: null,
        createdAt: ts,
        revokedAt: null,
      });
      await tx.insert(publicClubProfiles).values({
        id: profileId,
        tenantId,
        slug,
        displayName: clubName,
        logoAssetId: null,
        isPublished: true,
        createdAt: ts,
      });
      await tx
        .update(accessRequests)
        .set({
          status: "APPROVED",
          reviewedAt: ts,
          reviewedByUserId: staffUserId,
          targetTenantId: tenantId,
        })
        .where(eq(accessRequests.id, requestId));
      await tx.insert(auditLog).values({
        id: randomUUID(),
        tenantId: null,
        actorUserId: staffUserId,
        action: "access_request.approved",
        entityType: "access_request",
        entityId: requestId,
        metaJson: JSON.stringify({ type: "AFFILIATE_CLUB", newTenantId: tenantId }),
        createdAt: ts,
      });
    });
    return { ok: true };
  }

  return { error: "Unknown request type" };
}

export async function rejectRequest(
  staffUserId: string,
  requestId: string,
  noteFromAdmin?: string
): Promise<{ ok: true } | { error: string }> {
  const req = await db.query.accessRequests.findFirst({
    where: eq(accessRequests.id, requestId),
    columns: { id: true, status: true, targetTenantId: true },
  });
  if (!req) return { error: "Request not found" };
  if (req.status !== "PENDING") return { error: "Request is not pending" };

  const ts = new Date().toISOString();
  await db.transaction(async (tx) => {
    await tx
      .update(accessRequests)
      .set({
        status: "REJECTED",
        reviewedAt: ts,
        reviewedByUserId: staffUserId,
        noteFromAdmin: noteFromAdmin?.trim() || null,
      })
      .where(eq(accessRequests.id, requestId));
    await tx.insert(auditLog).values({
      id: randomUUID(),
      tenantId: req.targetTenantId ?? undefined,
      actorUserId: staffUserId,
      action: "access_request.rejected",
      entityType: "access_request",
      entityId: requestId,
      metaJson: noteFromAdmin ? JSON.stringify({ noteFromAdmin }) : "{}",
      createdAt: ts,
    });
  });
  return { ok: true };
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
 * For JOIN_CLUB: only requests targeting tenants where user has admin/manager/owner.
 * For AFFILIATE_CLUB: included if user has at least one approver membership (any tenant).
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
  const hasApproverRole = approverTenantIds.length > 0;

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
    if (r.type === "AFFILIATE_CLUB") return hasApproverRole;
    if (r.type === "JOIN_CLUB" && r.targetTenantId) {
      return approverTenantIds.includes(r.targetTenantId);
    }
    return false;
  });

  return filtered as StaffAccessRequestItem[];
}

/** List PENDING AFFILIATE_CLUB requests (admin only). */
export async function listPendingAffiliationRequests(): Promise<StaffAccessRequestItem[]> {
  const rows = await db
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
      requestedByEmail: users.email,
    })
    .from(accessRequests)
    .innerJoin(users, eq(accessRequests.requestedByUserId, users.id))
    .where(
      and(
        eq(accessRequests.status, "PENDING"),
        eq(accessRequests.type, "AFFILIATE_CLUB")
      )
    );
  return rows as StaffAccessRequestItem[];
}
