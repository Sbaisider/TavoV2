// src/app/api/console/cashier/checkin/route.ts
/*
POST /api/console/cashier/checkin - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function POST() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
