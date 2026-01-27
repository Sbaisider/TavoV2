// src/app/api/console/events/[eventId]/ticket-types-boxoffice/route.ts
/*
GET /api/console/events/[eventId]/ticket-types-boxoffice - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function GET() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
