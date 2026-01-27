// src/app/api/console/cashier/events/route.ts
/*
GET /api/console/cashier/events - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function GET() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
