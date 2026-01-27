// src/lib/ticketTypes.ts
/*
Shared TypeScript types and Zod schemas for ticket types in events.options.tickets
*/
import { z } from "zod";

/* ========== TYPES ========== */

export type TicketChannels = {
  boxoffice: boolean;
  online_qr: boolean;
  presale_print: boolean;
};

export type TicketType = {
  id: string;
  name: string;
  priceCents: number;
  currency: string;
  quantityTotal: number;
  quantitySold: number;
  saleStartAt: string | null;
  saleEndAt: string | null;
  maxPerUser: number | null;
  status: string;
  channels?: TicketChannels; // Opzionale per retrocompatibilità
};

/* ========== ZOD SCHEMAS ========== */

export const ZTicketChannels = z.object({
  boxoffice: z.boolean(),
  online_qr: z.boolean(),
  presale_print: z.boolean(),
});

export const ZTicketChannelsPartial = ZTicketChannels.partial();

export const ZTicketType = z.object({
  id: z.string().uuid(),
  name: z.string().min(1, "Nome biglietto richiesto"),
  priceCents: z.number().int().min(0, "Prezzo deve essere >= 0"),
  currency: z.string().min(1, "Valuta richiesta"),
  quantityTotal: z.number().int().min(1, "Quantità totale deve essere >= 1"),
  quantitySold: z.number().int().min(0).default(0),
  saleStartAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).nullable().optional(),
  saleEndAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).nullable().optional(),
  maxPerUser: z.number().int().min(1).nullable().optional(),
  status: z.string().default("active"),
  channels: ZTicketChannelsPartial.optional(),
});

export const ZTicketTypeArray = z.array(ZTicketType);

/* ========== HELPER FUNCTIONS ========== */

/**
 * Restituisce i canali di default per un ticket type
 */
export function defaultTicketChannels(): TicketChannels {
  return {
    boxoffice: true,
    online_qr: false,
    presale_print: false,
  };
}

/**
 * Normalizza i canali di un ticket type, aggiungendo i default se mancanti
 */
export function normalizeTicketChannels(ticket: any): TicketType {
  const channels = ticket.channels || defaultTicketChannels();
  
  // Assicura che tutti i canali siano presenti con i default
  const normalizedChannels: TicketChannels = {
    boxoffice: channels.boxoffice !== undefined ? channels.boxoffice : true,
    online_qr: channels.online_qr !== undefined ? channels.online_qr : false,
    presale_print: channels.presale_print !== undefined ? channels.presale_print : false,
  };

  return {
    ...ticket,
    channels: normalizedChannels,
  };
}

/**
 * Normalizza un array di ticket types, aggiungendo i canali default se mancanti
 */
export function normalizeTicketTypes(tickets: any[]): TicketType[] {
  if (!Array.isArray(tickets)) {
    return [];
  }
  return tickets.map(normalizeTicketChannels);
}
