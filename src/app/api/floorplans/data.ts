/**
 * Safe parse/validation and build of floorplan dataJson (SQLite-compatible TEXT).
 * Shape: { tables: [], columns: [], settings: {} }
 */
export type FloorplanData = {
  tables: unknown[];
  columns: unknown[];
  settings: Record<string, unknown>;
};

const DEFAULT_DATA: FloorplanData = {
  tables: [],
  columns: [],
  settings: {},
};

export function parseFloorplanDataJson(json: string): FloorplanData {
  try {
    const raw = JSON.parse(json) as unknown;
    if (raw === null || typeof raw !== "object") return DEFAULT_DATA;
    const o = raw as Record<string, unknown>;
    return {
      tables: Array.isArray(o.tables) ? o.tables : DEFAULT_DATA.tables,
      columns: Array.isArray(o.columns) ? o.columns : DEFAULT_DATA.columns,
      settings: o.settings !== null && typeof o.settings === "object" && !Array.isArray(o.settings)
        ? (o.settings as Record<string, unknown>)
        : DEFAULT_DATA.settings,
    };
  } catch {
    return DEFAULT_DATA;
  }
}

export function buildFloorplanDataJson(obj: Partial<FloorplanData>): string {
  const data: FloorplanData = {
    tables: Array.isArray(obj.tables) ? obj.tables : DEFAULT_DATA.tables,
    columns: Array.isArray(obj.columns) ? obj.columns : DEFAULT_DATA.columns,
    settings:
      obj.settings !== null && obj.settings !== undefined && typeof obj.settings === "object" && !Array.isArray(obj.settings)
        ? (obj.settings as Record<string, unknown>)
        : DEFAULT_DATA.settings,
  };
  return JSON.stringify(data);
}

/** Validate incoming body and build dataJson; throws if JSON is invalid when provided as string */
export function buildDataJsonFromBody(body: {
  tables?: unknown;
  columns?: unknown;
  settings?: unknown;
  dataJson?: string;
}): string {
  if (typeof body.dataJson === "string" && body.dataJson.trim() !== "") {
    try {
      JSON.parse(body.dataJson);
      return body.dataJson.trim();
    } catch {
      throw new Error("INVALID_JSON");
    }
  }
  return buildFloorplanDataJson({
    tables: Array.isArray(body.tables) ? body.tables : undefined,
    columns: Array.isArray(body.columns) ? body.columns : undefined,
    settings:
      body.settings !== null && typeof body.settings === "object" && !Array.isArray(body.settings)
        ? (body.settings as Record<string, unknown>)
        : undefined,
  });
}
