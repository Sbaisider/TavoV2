// src/app/api/console/cashier/tickets/issue/route.ts
/*
POST /api/console/cashier/tickets/issue - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function POST() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
