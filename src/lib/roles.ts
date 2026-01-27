// src/lib/roles.ts

/**
 * Ruoli disponibili per utenti all'interno di un tenant
 */
export type TenantRole =
  | "CLIENT"
  | "PR"
  | "STAFF"
  | "BAR"
  | "MANAGER"
  | "TENANT_ADMIN";

/**
 * Verifica se un array di ruoli contiene un ruolo specifico
 */
export function hasRole(roles: TenantRole[] | string[], role: TenantRole): boolean {
  return roles.includes(role);
}

/**
 * Normalizza un array di ruoli: deduplica e converte in uppercase
 * @param input - Array di stringhe o ruoli
 * @returns Array di TenantRole normalizzati e deduplicati
 */
export function normalizeRoles(input: (string | TenantRole)[]): TenantRole[] {
  const normalized = input.map((r) => r.toUpperCase() as TenantRole);
  const unique = Array.from(new Set(normalized));
  return unique.filter((r) =>
    ["CLIENT", "PR", "STAFF", "BAR", "MANAGER", "TENANT_ADMIN"].includes(r)
  ) as TenantRole[];
}



