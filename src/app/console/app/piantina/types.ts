// Data model for Table Floor Plan

export type PaymentMethod = "cash" | "card" | "other";

export type PaymentEntry = {
  personLabel: string;
  amount: number;
  method: PaymentMethod;
  paid: boolean;
};

export type Table = {
  id: string;
  name: string;
  capacity: number; // pax
  x: number;
  y: number;
  width: number;
  height: number;
  payments: PaymentEntry[];
};

export type Obstacle = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Floorplan = {
  id: string;
  name: string;
  mapWidth: number;
  mapHeight: number;
  tables: Table[];
  obstacles: Obstacle[];
  isSaved: boolean;
  savedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export const DEFAULT_TABLE_WIDTH = 120;
export const DEFAULT_TABLE_HEIGHT = 70;
export const DEFAULT_COLUMN_SIZE = 96;
/** Inner margin: tables/columns cannot touch the map border; clamping uses this (invisible). */
export const SAFE_MARGIN = 40;
/** Target logical map width (no scroll, no scaling). Existing data with larger mapWidth is migrated to this. */
export const TARGET_MAP_WIDTH = 850;
export const DEFAULT_MAP_WIDTH = TARGET_MAP_WIDTH;
export const DEFAULT_MAP_HEIGHT = 700;
export const PAYMENT_METHODS: PaymentMethod[] = ["cash", "card", "other"];

export function totalPaidAmount(payments: PaymentEntry[]): number {
  return payments.filter((p) => p.paid).reduce((sum, p) => sum + p.amount, 0);
}

export function paidCount(payments: PaymentEntry[]): number {
  return payments.filter((p) => p.paid).length;
}
