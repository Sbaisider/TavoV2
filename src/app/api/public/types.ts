// src/app/api/public/types.ts
// Tipi DTO per API pubbliche consumer flow

/**
 * DTO per evento pubblico
 */
export type EventPublicDTO = {
  id: string;
  title: string;
  startAt: string; // ISO 8601 timestamp
  description?: string;
};

/**
 * DTO per ticket type pubblico
 */
export type TicketTypePublicDTO = {
  id: string;
  name: string;
  description?: string;
  priceCents: number;
  currency: string; // es. "EUR"
  capacity?: number; // null se illimitato
  available?: number; // capacity - sold - reserved (se capacity esiste)
  salesStart?: string; // ISO 8601 timestamp
  salesEnd?: string; // ISO 8601 timestamp
};

/**
 * DTO per tenant pubblico (basic info)
 */
export type TenantPublicDTO = {
  id: string;
  name: string;
  slug: string;
  city?: string;
  status: string;
};
