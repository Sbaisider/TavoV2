"use client";

import type { Table, Floorplan, Obstacle } from "./types";
import {
  DEFAULT_TABLE_WIDTH,
  DEFAULT_TABLE_HEIGHT,
  DEFAULT_MAP_WIDTH,
  DEFAULT_MAP_HEIGHT,
  DEFAULT_COLUMN_SIZE,
  TARGET_MAP_WIDTH,
  SAFE_MARGIN,
} from "./types";

function generateObstacleId(): string {
  return `obs-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const LS_FLOORPLANS_KEY = "tavo-floorplans-v2";
export const LS_ACTIVE_ID_KEY = "tavo-floorplans-active-id-v2";
const LS_FLOORPLANS_KEY_V1 = "tavo-floorplans-v1";
const LS_ACTIVE_ID_KEY_V1 = "tavo-floorplans-active-id";

function generateId(): string {
  return `fp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function generateTableId(): string {
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createDefaultTable(index: number, x: number, y: number): Table {
  return {
    id: generateTableId(),
    name: `Tavolo ${index + 1}`,
    capacity: 4,
    x,
    y,
    width: DEFAULT_TABLE_WIDTH,
    height: DEFAULT_TABLE_HEIGHT,
    payments: [],
  };
}

function placeTablesInGrid(
  count: number,
  mapWidth: number,
  mapHeight: number
): Table[] {
  const tables: Table[] = [];
  const pad = SAFE_MARGIN;
  const cols = Math.max(
    1,
    Math.floor((mapWidth - pad * 2) / (DEFAULT_TABLE_WIDTH + 16))
  );
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const px = pad + col * (DEFAULT_TABLE_WIDTH + 16);
    const py = pad + row * (DEFAULT_TABLE_HEIGHT + 16);
    tables.push(createDefaultTable(i, px, py));
  }
  return tables;
}

export type FloorplanStoreState = {
  floorplans: Floorplan[];
  activeFloorplanId: string;
};

export type FloorplanStoreAction =
  | { type: "LOAD"; payload: { floorplans: Floorplan[]; activeId: string } | null }
  | { type: "REPLACE_FLOORPLANS"; payload: { floorplans: Floorplan[]; activeId: string } }
  | { type: "SET_ACTIVE"; payload: string }
  | { type: "CREATE_FLOORPLAN" }
  | { type: "DUPLICATE_FLOORPLAN"; payload: string }
  | { type: "SAVE_FLOORPLAN" }
  | { type: "RENAME_FLOORPLAN"; payload: { id: string; name: string } }
  | { type: "DELETE_FLOORPLAN"; payload: string }
  | { type: "CREATE_TABLES"; payload: number }
  | { type: "UPDATE_TABLE"; payload: { id: string; patch: Partial<Table> } }
  | { type: "DELETE_TABLE"; payload: string }
  | { type: "ADD_OBSTACLE"; payload?: void }
  | { type: "UPDATE_OBSTACLE"; payload: { id: string; patch: Partial<Obstacle> } }
  | { type: "DELETE_OBSTACLE"; payload: string }
  | { type: "SET_MAP_SIZE"; payload: { width: number; height: number } }
  | { type: "RESET_MAP_DIMENSIONS" }
  | { type: "RESET_ACTIVE" };

function sanitizeTable(raw: unknown): Table | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.id !== "string" || typeof t.x !== "number" || typeof t.y !== "number")
    return null;
  return {
    id: String(t.id),
    name: String(t.name ?? "Tavolo"),
    capacity: Math.max(0, Number(t.capacity) || 0),
    x: Number(t.x),
    y: Number(t.y),
    width: Math.max(20, Number(t.width) || DEFAULT_TABLE_WIDTH),
    height: Math.max(20, Number(t.height) || DEFAULT_TABLE_HEIGHT),
    payments: Array.isArray(t.payments)
      ? (t.payments as unknown[])
          .filter(
            (p) =>
              p &&
              typeof p === "object" &&
              ["cash", "card", "other"].includes(String((p as Record<string, unknown>).method))
          )
          .map((p) => {
            const x = p as Record<string, unknown>;
            return {
              personLabel: String(x.personLabel ?? ""),
              amount: Number(x.amount) || 0,
              method: x.method as "cash" | "card" | "other",
              paid: Boolean(x.paid),
            };
          })
      : [],
  };
}

function sanitizeObstacle(raw: unknown): Obstacle | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.x !== "number" || typeof o.y !== "number") return null;
  const width = Math.max(1, Number(o.width) || 1);
  const height = Math.max(1, Number(o.height) || 1);
  return {
    id: String(o.id),
    x: Number(o.x),
    y: Number(o.y),
    width,
    height,
  };
}

export function sanitizeFloorplan(raw: unknown): Floorplan | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Record<string, unknown>;
  if (typeof f.id !== "string" || typeof f.name !== "string") return null;
  const mapWidth =
    typeof f.mapWidth === "number" && f.mapWidth > 0 ? f.mapWidth : DEFAULT_MAP_WIDTH;
  const mapHeight =
    typeof f.mapHeight === "number" && f.mapHeight > 0 ? f.mapHeight : DEFAULT_MAP_HEIGHT;
  const tables = Array.isArray(f.tables)
    ? f.tables.map(sanitizeTable).filter((t): t is Table => t !== null)
    : [];
  const obstacles = Array.isArray(f.obstacles)
    ? f.obstacles.map(sanitizeObstacle).filter((o): o is Obstacle => o !== null)
    : [];
  const now = Date.now();
  const createdAt = typeof f.createdAt === "number" ? f.createdAt : now;
  const updatedAt = typeof f.updatedAt === "number" ? f.updatedAt : now;
  const isSaved = typeof f.isSaved === "boolean" ? f.isSaved : true;
  const savedAt =
    typeof f.savedAt === "number"
      ? f.savedAt
      : isSaved
        ? updatedAt
        : null;
  return {
    id: String(f.id),
    name: String(f.name),
    mapWidth,
    mapHeight,
    tables,
    obstacles,
    isSaved,
    savedAt,
    createdAt,
    updatedAt,
  };
}

function createDefaultFloorplan(name: string = "Main floorplan"): Floorplan {
  const now = Date.now();
  return {
    id: generateId(),
    name,
    mapWidth: DEFAULT_MAP_WIDTH,
    mapHeight: DEFAULT_MAP_HEIGHT,
    tables: [],
    obstacles: [],
    isSaved: false,
    savedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** Axis-aligned bounding box for a table. */
function tableAABB(table: Table): { x: number; y: number; w: number; h: number } {
  return { x: table.x, y: table.y, w: table.width, h: table.height };
}

/** AABB overlap (strict: no overlap if just touching). */
function aabbOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True if table collides with any other table (excluding excludeId) or any obstacle. */
function collidesWithAny(
  table: Table,
  otherTables: Table[],
  obstacles: Obstacle[],
  excludeTableId: string
): boolean {
  const box = tableAABB(table);
  for (const t of otherTables) {
    if (t.id === excludeTableId) continue;
    if (aabbOverlap(box, tableAABB(t))) return true;
  }
  for (const o of obstacles) {
    if (aabbOverlap(box, { x: o.x, y: o.y, w: o.width, h: o.height })) return true;
  }
  return false;
}

/** Clamp table x,y so the table stays inside the safe area (SAFE_MARGIN from edges). */
function clampTablePosition(
  table: Table,
  mapWidth: number,
  mapHeight: number
): { x: number; y: number } {
  const minX = SAFE_MARGIN;
  const minY = SAFE_MARGIN;
  const maxX = mapWidth - SAFE_MARGIN - table.width;
  const maxY = mapHeight - SAFE_MARGIN - table.height;
  const x = Math.max(minX, Math.min(maxX, table.x));
  const y = Math.max(minY, Math.min(maxY, table.y));
  return { x, y };
}

/** Clamp obstacle x,y inside the safe area (SAFE_MARGIN from edges). */
function clampObstaclePosition(
  o: Obstacle,
  mapWidth: number,
  mapHeight: number
): { x: number; y: number } {
  const minX = SAFE_MARGIN;
  const minY = SAFE_MARGIN;
  const maxX = mapWidth - SAFE_MARGIN - o.width;
  const maxY = mapHeight - SAFE_MARGIN - o.height;
  const x = Math.max(minX, Math.min(maxX, o.x));
  const y = Math.max(minY, Math.min(maxY, o.y));
  return { x, y };
}

/** True if obstacle overlaps any table or any other obstacle (excluding excludeId). */
function obstacleCollidesWithAny(
  obstacle: Obstacle,
  tables: Table[],
  obstacles: Obstacle[],
  excludeObstacleId: string
): boolean {
  const box = { x: obstacle.x, y: obstacle.y, w: obstacle.width, h: obstacle.height };
  for (const t of tables) {
    if (aabbOverlap(box, tableAABB(t))) return true;
  }
  for (const o of obstacles) {
    if (o.id === excludeObstacleId) continue;
    if (aabbOverlap(box, { x: o.x, y: o.y, w: o.width, h: o.height })) return true;
  }
  return false;
}

/**
 * Migrate a floorplan from old mapWidth to TARGET_MAP_WIDTH when old width was larger.
 * Scales all x positions by ratio, clamps, then resolves overlaps by shifting left/right.
 * Sizes and y positions unchanged. Save migrated data so it's stable.
 */
function migrateFloorplan(fp: Floorplan): Floorplan {
  if (fp.mapWidth <= TARGET_MAP_WIDTH) return fp;
  const ratio = TARGET_MAP_WIDTH / fp.mapWidth;
  const newMapWidth = TARGET_MAP_WIDTH;
  const newMapHeight = fp.mapHeight;

  let tables = fp.tables.map((t) => {
    let x = Math.round(t.x * ratio);
    x = Math.max(SAFE_MARGIN, Math.min(newMapWidth - SAFE_MARGIN - t.width, x));
    let y = Math.max(SAFE_MARGIN, Math.min(newMapHeight - SAFE_MARGIN - t.height, t.y));
    return { ...t, x, y };
  });
  let obstacles = fp.obstacles.map((o) => {
    let x = Math.round(o.x * ratio);
    x = Math.max(SAFE_MARGIN, Math.min(newMapWidth - SAFE_MARGIN - o.width, x));
    let y = Math.max(SAFE_MARGIN, Math.min(newMapHeight - SAFE_MARGIN - o.height, o.y));
    return { ...o, x, y };
  });

  function itemOverlapsAny(
    x: number,
    y: number,
    w: number,
    h: number,
    excludeTableId: string | null,
    excludeObstacleId: string | null
  ): boolean {
    const box = { x, y, w, h };
    for (const t of tables) {
      if (t.id === excludeTableId) continue;
      if (aabbOverlap(box, tableAABB(t))) return true;
    }
    for (const o of obstacles) {
      if (o.id === excludeObstacleId) continue;
      if (aabbOverlap(box, { x: o.x, y: o.y, w: o.width, h: o.height })) return true;
    }
    return false;
  }

  const STEP = 1;
  const MAX_SHIFT = 300;

  const minTableX = (t: Table) => SAFE_MARGIN;
  const maxTableX = (t: Table) => newMapWidth - SAFE_MARGIN - t.width;
  const minObstacleX = (o: Obstacle) => SAFE_MARGIN;
  const maxObstacleX = (o: Obstacle) => newMapWidth - SAFE_MARGIN - o.width;

  for (let i = 0; i < tables.length; i++) {
    const t = tables[i];
    let x = t.x;
    if (!itemOverlapsAny(x, t.y, t.width, t.height, t.id, null)) continue;
    for (let d = -STEP; d >= -MAX_SHIFT; d -= STEP) {
      const tryX = Math.max(minTableX(t), Math.min(maxTableX(t), x + d));
      if (!itemOverlapsAny(tryX, t.y, t.width, t.height, t.id, null)) {
        x = tryX;
        break;
      }
    }
    if (itemOverlapsAny(x, t.y, t.width, t.height, t.id, null)) {
      for (let d = STEP; d <= MAX_SHIFT; d += STEP) {
        const tryX = Math.max(minTableX(t), Math.min(maxTableX(t), x + d));
        if (!itemOverlapsAny(tryX, t.y, t.width, t.height, t.id, null)) {
          x = tryX;
          break;
        }
      }
    }
    tables[i] = { ...t, x };
  }
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    let x = o.x;
    if (!itemOverlapsAny(x, o.y, o.width, o.height, null, o.id)) continue;
    for (let d = -STEP; d >= -MAX_SHIFT; d -= STEP) {
      const tryX = Math.max(minObstacleX(o), Math.min(maxObstacleX(o), x + d));
      if (!itemOverlapsAny(tryX, o.y, o.width, o.height, null, o.id)) {
        x = tryX;
        break;
      }
    }
    if (itemOverlapsAny(x, o.y, o.width, o.height, null, o.id)) {
      for (let d = STEP; d <= MAX_SHIFT; d += STEP) {
        const tryX = Math.max(minObstacleX(o), Math.min(maxObstacleX(o), x + d));
        if (!itemOverlapsAny(tryX, o.y, o.width, o.height, null, o.id)) {
          x = tryX;
          break;
        }
      }
    }
    obstacles[i] = { ...o, x };
  }

  return { ...fp, mapWidth: newMapWidth, tables, obstacles, updatedAt: Date.now() };
}

function updateActiveFloorplan(
  state: FloorplanStoreState,
  updater: (fp: Floorplan) => Floorplan
): FloorplanStoreState {
  const idx = state.floorplans.findIndex((f) => f.id === state.activeFloorplanId);
  if (idx === -1) return state;
  const next = [...state.floorplans];
  next[idx] = { ...updater(next[idx]), updatedAt: Date.now() };
  return { ...state, floorplans: next };
}

export function floorplanStoreReducer(
  state: FloorplanStoreState,
  action: FloorplanStoreAction
): FloorplanStoreState {
  switch (action.type) {
    case "LOAD": {
      if (!action.payload || !Array.isArray(action.payload.floorplans)) {
        const defaultFp = createDefaultFloorplan();
        return {
          floorplans: [defaultFp],
          activeFloorplanId: defaultFp.id,
        };
      }
      const floorplans = action.payload.floorplans
        .map(sanitizeFloorplan)
        .filter((f): f is Floorplan => f !== null)
        .map(migrateFloorplan);
      if (floorplans.length === 0) {
        const defaultFp = createDefaultFloorplan();
        return {
          floorplans: [defaultFp],
          activeFloorplanId: defaultFp.id,
        };
      }
      const activeId = action.payload.activeId;
      const activeExists = floorplans.some((f) => f.id === activeId);
      return {
        floorplans,
        activeFloorplanId: activeExists ? activeId : floorplans[0].id,
      };
    }

    case "REPLACE_FLOORPLANS": {
      const floorplans = action.payload.floorplans
        .map(sanitizeFloorplan)
        .filter((f): f is Floorplan => f !== null)
        .map(migrateFloorplan);
      if (floorplans.length === 0) {
        const defaultFp = createDefaultFloorplan();
        return {
          floorplans: [defaultFp],
          activeFloorplanId: defaultFp.id,
        };
      }
      const activeExists = floorplans.some((f) => f.id === action.payload.activeId);
      return {
        floorplans,
        activeFloorplanId: activeExists ? action.payload.activeId : floorplans[0].id,
      };
    }

    case "SET_ACTIVE": {
      const exists = state.floorplans.some((f) => f.id === action.payload);
      if (!exists) return state;
      return { ...state, activeFloorplanId: action.payload };
    }

    case "CREATE_FLOORPLAN": {
      const name = `Piantina ${state.floorplans.length + 1}`;
      const newFp = createDefaultFloorplan(name);
      return {
        ...state,
        floorplans: [...state.floorplans, newFp],
        activeFloorplanId: newFp.id,
      };
    }

    case "SAVE_FLOORPLAN": {
      return updateActiveFloorplan(state, (fp) => {
        const now = Date.now();
        return {
          ...fp,
          isSaved: true,
          savedAt: now,
          updatedAt: now,
        };
      });
    }

    case "DUPLICATE_FLOORPLAN": {
      const src = state.floorplans.find((f) => f.id === action.payload);
      if (!src) return state;
      const now = Date.now();
      const copy: Floorplan = {
        ...src,
        id: generateId(),
        name: `${src.name} (copia)`,
        tables: src.tables.map((t) => ({
          ...t,
          id: generateTableId(),
          payments: t.payments.map((p) => ({ ...p })),
        })),
        obstacles: (src.obstacles ?? []).map((o) => ({
          ...o,
          id: generateObstacleId(),
        })),
        isSaved: false,
        savedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      return {
        ...state,
        floorplans: [...state.floorplans, copy],
        activeFloorplanId: copy.id,
      };
    }

    case "RENAME_FLOORPLAN": {
      return {
        ...state,
        floorplans: state.floorplans.map((f) =>
          f.id === action.payload.id
            ? { ...f, name: action.payload.name.trim() || f.name, updatedAt: Date.now() }
            : f
        ),
      };
    }

    case "DELETE_FLOORPLAN": {
      if (state.floorplans.length <= 1) return state;
      const next = state.floorplans.filter((f) => f.id !== action.payload);
      const wasActive = state.activeFloorplanId === action.payload;
      const nextActiveId = wasActive
        ? (next[0]?.id ?? state.activeFloorplanId)
        : state.activeFloorplanId;
      return {
        floorplans: next,
        activeFloorplanId: nextActiveId,
      };
    }

    case "CREATE_TABLES": {
      return updateActiveFloorplan(state, (fp) => {
        const n = Math.max(1, Math.min(50, action.payload));
        const existing = fp.tables.length;
        const newTables = placeTablesInGrid(n, fp.mapWidth, fp.mapHeight).map((t, i) => ({
          ...t,
          name: `Tavolo ${existing + i + 1}`,
        }));
        return { ...fp, tables: [...fp.tables, ...newTables] };
      });
    }

    case "UPDATE_TABLE": {
      return updateActiveFloorplan(state, (fp) => {
        const tables = fp.tables.map((t) => {
          if (t.id !== action.payload.id) return t;
          const updated = { ...t, ...action.payload.patch };
          const { x, y } = clampTablePosition(updated, fp.mapWidth, fp.mapHeight);
          const clamped = { ...updated, x, y };
          if (collidesWithAny(clamped, fp.tables, fp.obstacles, t.id)) return t;
          return clamped;
        });
        return { ...fp, tables };
      });
    }

    case "DELETE_TABLE": {
      return updateActiveFloorplan(state, (fp) => ({
        ...fp,
        tables: fp.tables.filter((t) => t.id !== action.payload),
      }));
    }

    case "ADD_OBSTACLE": {
      return updateActiveFloorplan(state, (fp) => {
        const newObstacle: Obstacle = {
          id: generateObstacleId(),
          x: SAFE_MARGIN,
          y: SAFE_MARGIN,
          width: DEFAULT_COLUMN_SIZE,
          height: DEFAULT_COLUMN_SIZE,
        };
        return { ...fp, obstacles: [...fp.obstacles, newObstacle] };
      });
    }

    case "UPDATE_OBSTACLE": {
      return updateActiveFloorplan(state, (fp) => {
        const obstacles = fp.obstacles.map((o) => {
          if (o.id !== action.payload.id) return o;
          const updated = { ...o, ...action.payload.patch };
          const { x, y } = clampObstaclePosition(updated, fp.mapWidth, fp.mapHeight);
          const clamped = { ...updated, x, y };
          if (obstacleCollidesWithAny(clamped, fp.tables, fp.obstacles, o.id)) return o;
          return clamped;
        });
        return { ...fp, obstacles };
      });
    }

    case "DELETE_OBSTACLE": {
      return updateActiveFloorplan(state, (fp) => ({
        ...fp,
        obstacles: fp.obstacles.filter((o) => o.id !== action.payload),
      }));
    }

    case "SET_MAP_SIZE": {
      return updateActiveFloorplan(state, (fp) => ({
        ...fp,
        mapWidth: action.payload.width,
        mapHeight: action.payload.height,
      }));
    }

    case "RESET_MAP_DIMENSIONS": {
      return updateActiveFloorplan(state, (fp) => ({
        ...fp,
        mapWidth: DEFAULT_MAP_WIDTH,
        mapHeight: DEFAULT_MAP_HEIGHT,
      }));
    }

    case "RESET_ACTIVE": {
      return updateActiveFloorplan(state, (fp) => ({
        ...fp,
        tables: [],
        obstacles: [],
        mapWidth: DEFAULT_MAP_WIDTH,
        mapHeight: DEFAULT_MAP_HEIGHT,
      }));
    }

    default:
      return state;
  }
}

export function loadFromStorage(): {
  floorplans: Floorplan[];
  activeId: string;
} | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = localStorage.getItem(LS_FLOORPLANS_KEY);
  let activeRaw: string | null = localStorage.getItem(LS_ACTIVE_ID_KEY);
  if (!raw) {
    raw = localStorage.getItem(LS_FLOORPLANS_KEY_V1);
    activeRaw = localStorage.getItem(LS_ACTIVE_ID_KEY_V1);
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      console.warn("[Piantina] localStorage floorplans is not an array");
      return null;
    }
    const floorplans = parsed
      .map(sanitizeFloorplan)
      .filter((f): f is Floorplan => f !== null)
      .map(migrateFloorplan);
    if (floorplans.length === 0) {
      console.warn("[Piantina] No valid floorplans after parse/migrate");
      return null;
    }
    const activeId =
      typeof activeRaw === "string" && activeRaw && floorplans.some((f) => f.id === activeRaw)
        ? activeRaw
        : floorplans[0].id;
    return { floorplans, activeId };
  } catch (e) {
    console.warn("[Piantina] Failed to parse floorplans from localStorage", e);
    return null;
  }
}

export function saveToStorage(state: FloorplanStoreState): void {
  if (typeof window === "undefined") return;
  if (!state.floorplans.length) return;
  try {
    localStorage.setItem(LS_FLOORPLANS_KEY, JSON.stringify(state.floorplans));
    localStorage.setItem(LS_ACTIVE_ID_KEY, state.activeFloorplanId);
  } catch {
    // ignore
  }
}

export const initialFloorplanStoreState: FloorplanStoreState = {
  floorplans: [],
  activeFloorplanId: "",
};
