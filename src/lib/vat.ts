// src/lib/vat.ts
export function normalizeVat(vat: string): string {
  return String(vat || "").replace(/\s|[^A-Za-z0-9]/g, "").toUpperCase();
}

/**
 * Soft-check P.IVA / VAT.
 * - IT: 11 cifre
 * - EU grezzo: 2 lettere + 2-20 alfanumerici (non fa chiamate VIES)
 */
export function isValidVatSoft(vat: string): boolean {
  const v = normalizeVat(vat);
  if (!v) return false;
  if (/^\d{11}$/.test(v)) return true;          // IT
  if (/^[A-Z]{2}[A-Z0-9]{2,20}$/.test(v)) return true; // EU grezzo
  return false;
}

/** Hook per futura integrazione VIES (sincrono finto per ora). */
export async function validateVatOfficial(_vat: string): Promise<{
  ok: boolean; country?: string; normalized?: string;
}> {
  // Qui un giorno chiamerai VIES o un provider esterno.
  // Per ora facciamo passare solo se supera il soft-check.
  const n = normalizeVat(_vat);
  return { ok: isValidVatSoft(n), normalized: n, country: n.slice(0, 2) };
}
