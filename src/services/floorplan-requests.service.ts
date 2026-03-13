import { randomUUID } from "crypto";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanRequestsRepo from "@/repos/floorplan-requests.repo";
import type { FloorplanRequest } from "@/db/schema";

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

  const existingRequests = await floorplanRequestsRepo.listByTenantId(tenantId);
  const hasPending = existingRequests.some((r) => r.status === "PENDING");
  if (hasPending) {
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

  return { ok: true, request };
}

/**
 * Return the latest request for a tenant (or null if none), using createdAt ordering.
 */
export async function getLatestRequestForTenant(
  tenantId: string
): Promise<FloorplanRequest | null> {
  const list = await floorplanRequestsRepo.listByTenantId(tenantId);
  return list[0] ?? null;
}

