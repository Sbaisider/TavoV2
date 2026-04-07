export type SerataTavoliViewMode = "table" | "map" | "split";

const STORAGE_PREFIX = "tavo:serata-tavoli-view:";

export function serataTavoliViewStorageKey(eventId: string): string {
  return `${STORAGE_PREFIX}${eventId}`;
}

export function parseSerataTavoliViewMode(raw: string | null): SerataTavoliViewMode | null {
  if (raw === "table" || raw === "map" || raw === "split") return raw;
  return null;
}

export function readSerataTavoliViewMode(eventId: string): SerataTavoliViewMode | null {
  if (typeof window === "undefined") return null;
  try {
    return parseSerataTavoliViewMode(localStorage.getItem(serataTavoliViewStorageKey(eventId)));
  } catch {
    return null;
  }
}

export function writeSerataTavoliViewMode(eventId: string, mode: SerataTavoliViewMode): void {
  try {
    localStorage.setItem(serataTavoliViewStorageKey(eventId), mode);
  } catch {
    /* ignore quota / private mode */
  }
}
