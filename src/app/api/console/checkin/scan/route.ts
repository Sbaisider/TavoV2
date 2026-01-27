// src/app/api/console/checkin/scan/route.ts
/*
POST /api/console/checkin/scan - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function POST() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
