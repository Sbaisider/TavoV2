/** Opzioni per select zona (prenotazioni sede). */
export type ZoneSelectRow = { value: string; label: string };

/**
 * Elenco zone configurabili + eventuale valore salvato non più in elenco (compatibilità dati storici).
 */
export function buildZoneSelectRows(configuredNames: string[], currentValue: string): ZoneSelectRow[] {
  const trimmedConfigured = [...new Set(configuredNames.map((n) => n.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "it", { numeric: true })
  );

  const cur = currentValue.trim();
  const lowerSet = new Set(trimmedConfigured.map((n) => n.toLowerCase()));
  const legacy = cur.length > 0 && !lowerSet.has(cur.toLowerCase());

  const rows: ZoneSelectRow[] = trimmedConfigured.map((n) => ({ value: n, label: n }));
  if (legacy) {
    rows.unshift({
      value: cur,
      label: `${cur} (valore precedente, non in elenco)`,
    });
  }
  return rows;
}

export function zoneSelectShouldDisable(configuredNames: string[], currentValue: string): boolean {
  const cur = currentValue.trim();
  const hasConfigured = configuredNames.some((n) => n.trim().length > 0);
  const rows = buildZoneSelectRows(configuredNames, currentValue);
  if (rows.length === 0 && cur.length === 0) return true;
  if (!hasConfigured && cur.length === 0) return true;
  return false;
}
