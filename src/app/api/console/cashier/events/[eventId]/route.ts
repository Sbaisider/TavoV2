// src/app/api/console/cashier/events/[eventId]/route.ts
/*
GET /api/console/cashier/events/[eventId] - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function GET() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
