import "server-only";
import { randomUUID } from "crypto";
import { db, sqliteDb } from "@/db";
import { auditLog } from "@/db/schema";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import type { FloorplanRequest } from "@/db/schema";
import { sendFloorplanRequestReceivedEmail } from "@/lib/mailer";

export const FLOORPLAN_REQUEST_ERROR_CODES = {
  FLOORPLAN_ALREADY_EXISTS: "FLOORPLAN_ALREADY_EXISTS",
  FLOORPLAN_REQUEST_ALREADY_PENDING: "FLOORPLAN_REQUEST_ALREADY_PENDING",
  FLOORPLAN_REQUEST_NOT_FOUND: "FLOORPLAN_REQUEST_NOT_FOUND",
  FLOORPLAN_REQUEST_NOT_PENDING: "FLOORPLAN_REQUEST_NOT_PENDING",
} as const;

export type FloorplanRequestErrorCode =
  (typeof FLOORPLAN_REQUEST_ERROR_CODES)[keyof typeof FLOORPLAN_REQUEST_ERROR_CODES];

export type CreateFloorplanRequestResult =
  | { ok: true; request: FloorplanRequest }
  | { ok: false; code: FloorplanRequestErrorCode; message: string };

type CreateFloorplanRequestInput = {
  tenantId: string;
  requestedByUserId: string;
  locationId?: string | null;
  noteFromUser?: string | null;
};

/**
 * Create a floorplan request for a tenant, enforcing core invariants:
 * - A tenant that already has at least one floorplan cannot request another.
 * - A tenant cannot have more than one PENDING request.
 *
 * This is the domain gateway used by club and generic floorplan-request APIs.
 */
export async function createRequestForTenant(
  input: CreateFloorplanRequestInput
): Promise<CreateFloorplanRequestResult> {
  const { tenantId, requestedByUserId } = input;

  const existingFloorplans = await floorplansRepo.listByTenantId(tenantId);
  const hasAnyFloorplan = existingFloorplans.some((fp) => fp.isActive);
  if (hasAnyFloorplan) {
    return {
      ok: false,
      code: FLOORPLAN_REQUEST_ERROR_CODES.FLOORPLAN_ALREADY_EXISTS,
      message: "Questo club ha già una piantina configurata.",
    };
  }

  const latest = await floorplanRequestsRepo.findLatestByTenantId(tenantId);
  if (latest?.status === "PENDING") {
    return {
      ok: false,
      code: FLOORPLAN_REQUEST_ERROR_CODES.FLOORPLAN_REQUEST_ALREADY_PENDING,
      message: "Esiste già una richiesta piantina in attesa per questo club.",
    };
  }

  const id = randomUUID();
  const now = new Date().toISOString();

  await floorplanRequestsRepo.create({
    id,
    tenantId,
    requestedByUserId,
    locationId: input.locationId ?? null,
    noteFromUser: input.noteFromUser ?? null,
    status: "PENDING",
    createdAt: now,
  });

  const row = await floorplanRequestsRepo.getById(id);
  const request = row!;

  await db.insert(auditLog).values({
    id: randomUUID(),
    tenantId,
    actorUserId: requestedByUserId,
    action: "floorplan_request.created",
    entityType: "floorplan_request",
    entityId: id,
    metaJson: JSON.stringify({
      locationId: request.locationId,
    }),
    createdAt: now,
  });

  // Email "noreply" di conferma ricezione al richiedente — fire-and-forget.
  // La richiesta è già committata: un errore SMTP non deve far fallire la creazione.
  const requesterRow = sqliteDb
    .prepare(`SELECT email, display_name AS displayName FROM users WHERE id = ?`)
    .get(requestedByUserId) as { email: string; displayName: string } | undefined;
  const tenantRow = sqliteDb
    .prepare(`SELECT name FROM tenants WHERE id = ?`)
    .get(tenantId) as { name: string } | undefined;
  if (requesterRow?.email) {
    sendFloorplanRequestReceivedEmail({
      to: requesterRow.email,
      displayName: requesterRow.displayName,
      clubName: tenantRow?.name ?? null,
    })
      .then((res) => {
        if (process.env.NODE_ENV !== "production") {
          console.log("[floorplan-request] received email result:", res);
        }
      })
      .catch((err) => {
        console.error("[floorplan-request] received email failed:", err);
      });
  } else {
    console.warn("[floorplan-request] requester email non trovata — email NON inviata", requestedByUserId);
  }

  return { ok: true, request };
}

/**
 * Return the latest request for a tenant (or null if none), by createdAt DESC, limit 1.
 */
export async function getLatestRequestForTenant(
  tenantId: string
): Promise<FloorplanRequest | null> {
  return floorplanRequestsRepo.findLatestByTenantId(tenantId);
}

