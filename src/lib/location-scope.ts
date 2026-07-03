/**
 * Member location-scope (RBAC). A membership is either:
 *  - ALL: full tenant access (no location restriction), or
 *  - LIMITED: access restricted to a set of location ids (sedi).
 *
 * Enforcement keys off `event.location_id` (NOT NULL) for operative resources and
 * `venue_table.location_id` (nullable) for tables. Per decision D4, a location-less
 * resource (null/empty location id = club-level, not tied to a sede) is treated as
 * unrestricted and is therefore allowed for LIMITED members.
 *
 * The scope fields live on the memberships table (`scope_type`, `scope_location_ids_json`)
 * and are surfaced to API handlers via `requireMembership` (see src/lib/rbac.ts).
 */

export type ActorLocationScope =
  | { type: "ALL" }
  | { type: "LIMITED"; locationIds: string[] };

/** Error code returned (403) when a LIMITED member touches an out-of-scope resource. */
export const LOCATION_SCOPE_FORBIDDEN_CODE = "LOCATION_SCOPE_FORBIDDEN";

/** Parse `scope_location_ids_json` into a clean string[] (defensive against malformed JSON). */
export function parseScopeLocationIds(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: string[] = [];
    for (const x of arr) {
      if (typeof x === "string") {
        const t = x.trim();
        if (t) out.push(t);
      }
    }
    return Array.from(new Set(out));
  } catch {
    return [];
  }
}

/** Serialize a scope-locations list for storage. null = no restriction stored. */
export function serializeScopeLocationIds(ids: string[] | null | undefined): string | null {
  if (!ids || ids.length === 0) return null;
  const cleaned = Array.from(new Set(ids.map((x) => String(x).trim()).filter(Boolean)));
  return cleaned.length ? JSON.stringify(cleaned) : null;
}

/** Build the actor scope from raw membership columns. Anything other than LIMITED → ALL. */
export function buildActorLocationScope(
  scopeType: string | null | undefined,
  scopeLocationIdsJson: string | null | undefined
): ActorLocationScope {
  if (scopeType === "LIMITED") {
    return { type: "LIMITED", locationIds: parseScopeLocationIds(scopeLocationIdsJson) };
  }
  return { type: "ALL" };
}

/**
 * Is the given location id within the actor's scope?
 * - ALL → always true.
 * - LIMITED + null/empty location (D4: location-less club resource) → true.
 * - LIMITED + non-empty location → true iff the location is in the scope set.
 */
export function isLocationInScope(
  scope: ActorLocationScope,
  locationId: string | null | undefined
): boolean {
  if (scope.type === "ALL") return true;
  const loc = (locationId ?? "").trim();
  if (loc === "") return true;
  return scope.locationIds.includes(loc);
}
