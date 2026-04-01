/**
 * Dimensioni uniformi per i tavoli sede runtime sulla mappa live serata.
 * Un solo fattore di scala applicato alla coppia base (proporzioni fisse); clamp su scala e su pixel min/max.
 */

export const RUNTIME_TABLE_BASE_W = 72;
export const RUNTIME_TABLE_BASE_H = 40;

/** Fattore globale di visualizzazione (es. 1.5 = tavoli runtime al 150% rispetto alla base pre-fattore). */
export const RUNTIME_TABLE_GLOBAL_VISUAL_FACTOR = 1.5;

/** Scala min/max (UI slider / localStorage). */
export const RUNTIME_TABLE_SCALE_MIN = 0.65;
export const RUNTIME_TABLE_SCALE_MAX = 2.2;

/** Larghezza/altezza assolute dopo scala (sicurezza). */
export const RUNTIME_TABLE_MIN_W = 48;
export const RUNTIME_TABLE_MAX_W = 240;
export const RUNTIME_TABLE_MIN_H = 28;
export const RUNTIME_TABLE_MAX_H = 135;

export function clampRuntimeTableScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(RUNTIME_TABLE_SCALE_MAX, Math.max(RUNTIME_TABLE_SCALE_MIN, scale));
}

/**
 * Pixel effettivi per tutti i tavoli runtime della serata (stessa coppia w×h).
 * Non usa dimensioni per-tavolo da floorplan o DB: la scala globale prevale sul rendering.
 */
export function runtimeTablePixelSize(scale: number): { w: number; h: number } {
  const s = clampRuntimeTableScale(scale);
  const f = RUNTIME_TABLE_GLOBAL_VISUAL_FACTOR;
  let w = Math.round(RUNTIME_TABLE_BASE_W * s * f);
  let h = Math.round(RUNTIME_TABLE_BASE_H * s * f);
  w = Math.min(RUNTIME_TABLE_MAX_W, Math.max(RUNTIME_TABLE_MIN_W, w));
  h = Math.min(RUNTIME_TABLE_MAX_H, Math.max(RUNTIME_TABLE_MIN_H, h));
  return { w, h };
}

export function runtimeTableScaleStorageKey(eventId: string): string {
  return `tavo.serataLive.runtimeTableScale:${eventId}`;
}

/**
 * Sotto questa scala UI (slider) sul tavolo runtime si mostra solo il codice (T1, T2…), non il nome cliente.
 */
export const RUNTIME_TABLE_SHOW_GUEST_NAME_MIN_UI_SCALE = 1.5;

/** Font proporzionali alla larghezza tavolo (coordinate SVG utente). */
export function runtimeVenueLabelFontSizes(w: number, h: number): { codePx: number; guestPx: number } {
  const codePx = Math.max(9, Math.min(22, Math.round(w * 0.17)));
  const guestPx = Math.max(7, Math.min(15, Math.round(w * 0.12)));
  const cap = Math.max(8, Math.round(h * 0.28));
  return {
    codePx: Math.min(codePx, cap + 4),
    guestPx: Math.min(guestPx, cap),
  };
}
