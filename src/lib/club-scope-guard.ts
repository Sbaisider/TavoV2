/**
 * Route-level location-scope guards for /api/club/[clubSlug]/* operative endpoints.
 *
 * Each guard resolves the resource's anchoring location (via its event, or directly for
 * venue tables) and checks it against the acting member's scope (from
 * `requireMembership(...).membership.scope`). ALL-scope actors short-circuit to allowed.
 *
 * Decision D3: single-resource reads/writes return 403 when out of scope (use guard*),
 * list endpoints return an empty/filtered result (use the is* booleans and short-circuit).
 *
 * Not-found / wrong-tenant resources return `true` (in-scope) so the downstream service
 * produces its normal NOT_FOUND response instead of being masked by a 403 here.
 */
import { NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import {
  isLocationInScope,
  LOCATION_SCOPE_FORBIDDEN_CODE,
  type ActorLocationScope,
} from "@/lib/location-scope";
import * as eventsRepo from "@/repos/events.repo";
import * as tableReservationsRepo from "@/repos/table-reservations.repo";
import * as eventOrdersRepo from "@/repos/event-orders.repo";
import * as eventOrderItemsRepo from "@/repos/event-order-items.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";

const FORBIDDEN_MSG = "Risorsa fuori dalla sede assegnata al tuo accesso";

function forbidden(requestId: string): NextResponse {
  return NextResponse.json(
    jsonErrorStructured(LOCATION_SCOPE_FORBIDDEN_CODE, FORBIDDEN_MSG, requestId),
    { status: 403 }
  );
}

/** True if the event's location is within the actor scope (or event missing → not our concern). */
export async function isEventInScope(
  scope: ActorLocationScope,
  tenantId: string,
  eventId: string
): Promise<boolean> {
  if (scope.type === "ALL") return true;
  const ev = await eventsRepo.getById(eventId);
  if (!ev || ev.tenantId !== tenantId) return true;
  return isLocationInScope(scope, ev.locationId);
}

/** True if the reservation's event location is within scope (reservation missing → not our concern). */
export async function isReservationInScope(
  scope: ActorLocationScope,
  tenantId: string,
  reservationId: string
): Promise<boolean> {
  if (scope.type === "ALL") return true;
  const r = await tableReservationsRepo.getByIdAndTenantId(reservationId, tenantId);
  if (!r) return true;
  return isEventInScope(scope, tenantId, r.eventId);
}

/** True if the order's event location is within scope (order missing/other tenant → not our concern). */
export async function isOrderInScope(
  scope: ActorLocationScope,
  tenantId: string,
  orderId: string
): Promise<boolean> {
  if (scope.type === "ALL") return true;
  const o = await eventOrdersRepo.getById(orderId);
  if (!o || o.tenantId !== tenantId) return true;
  return isEventInScope(scope, tenantId, o.eventId);
}

/**
 * True if the order-item's order is within scope. Resolves the item's REAL order id
 * (not a URL-supplied one) to prevent a LIMITED member from spoofing an in-scope orderId
 * in the path while mutating an item that belongs to an out-of-scope order.
 */
export async function isOrderItemInScope(
  scope: ActorLocationScope,
  tenantId: string,
  itemId: string
): Promise<boolean> {
  if (scope.type === "ALL") return true;
  const item = await eventOrderItemsRepo.getById(itemId);
  if (!item) return true;
  return isOrderInScope(scope, tenantId, item.orderId);
}

/** True if the venue table's location is within scope (table missing → not our concern; null location → allowed per D4). */
export async function isVenueTableInScope(
  scope: ActorLocationScope,
  tenantId: string,
  venueTableId: string
): Promise<boolean> {
  if (scope.type === "ALL") return true;
  const t = await venueTablesRepo.getByIdAndTenantId(venueTableId, tenantId);
  if (!t) return true;
  return isLocationInScope(scope, t.locationId);
}

/** 403 NextResponse if the event is out of scope, else null. */
export async function guardEventInScope(
  scope: ActorLocationScope,
  tenantId: string,
  eventId: string,
  requestId: string
): Promise<NextResponse | null> {
  return (await isEventInScope(scope, tenantId, eventId)) ? null : forbidden(requestId);
}

/** 403 NextResponse if the reservation is out of scope, else null. */
export async function guardReservationInScope(
  scope: ActorLocationScope,
  tenantId: string,
  reservationId: string,
  requestId: string
): Promise<NextResponse | null> {
  return (await isReservationInScope(scope, tenantId, reservationId)) ? null : forbidden(requestId);
}

/** 403 NextResponse if the order is out of scope, else null. */
export async function guardOrderInScope(
  scope: ActorLocationScope,
  tenantId: string,
  orderId: string,
  requestId: string
): Promise<NextResponse | null> {
  return (await isOrderInScope(scope, tenantId, orderId)) ? null : forbidden(requestId);
}

/** 403 NextResponse if the order-item's order is out of scope, else null. */
export async function guardOrderItemInScope(
  scope: ActorLocationScope,
  tenantId: string,
  itemId: string,
  requestId: string
): Promise<NextResponse | null> {
  return (await isOrderItemInScope(scope, tenantId, itemId)) ? null : forbidden(requestId);
}

/** 403 NextResponse if the venue table is out of scope, else null. */
export async function guardVenueTableInScope(
  scope: ActorLocationScope,
  tenantId: string,
  venueTableId: string,
  requestId: string
): Promise<NextResponse | null> {
  return (await isVenueTableInScope(scope, tenantId, venueTableId)) ? null : forbidden(requestId);
}
