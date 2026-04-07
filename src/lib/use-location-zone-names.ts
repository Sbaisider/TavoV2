"use client";

import { useCallback, useEffect, useState } from "react";

export async function fetchLocationZoneNames(locationId: string): Promise<string[] | null> {
  try {
    const res = await fetch(`/api/locations/${encodeURIComponent(locationId)}/zones`, {
      credentials: "same-origin",
    });
    const data = (await res.json()) as { ok?: boolean; data?: { zones?: Array<{ name: string }> } };
    if (!data?.ok || !Array.isArray(data.data?.zones)) return null;
    return data.data!.zones!.map((z) => String(z.name));
  } catch {
    return null;
  }
}

/**
 * Allinea le opzioni «Zona» alla sede della serata dopo modifiche in Sedi (anche in altro tab):
 * refetch al mount, al focus/visibility e tramite `refresh` (es. apertura modale).
 */
export function useRefreshedLocationZoneNames(
  eventLocationId: string | null | undefined,
  ssrNames: string[]
): readonly [string[], () => void] {
  const locationId = eventLocationId?.trim() || null;
  const [names, setNames] = useState(ssrNames);

  useEffect(() => {
    setNames(ssrNames);
  }, [ssrNames]);

  const refresh = useCallback(async () => {
    if (!locationId) return;
    const next = await fetchLocationZoneNames(locationId);
    if (next != null) setNames(next);
  }, [locationId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!locationId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onWinFocus = () => {
      void refresh();
    };
    window.addEventListener("focus", onWinFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onWinFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [locationId, refresh]);

  return [names, refresh] as const;
}
