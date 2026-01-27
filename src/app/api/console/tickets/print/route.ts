// src/app/api/console/tickets/print/route.ts
/*
GET /api/console/tickets/print - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function GET() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
