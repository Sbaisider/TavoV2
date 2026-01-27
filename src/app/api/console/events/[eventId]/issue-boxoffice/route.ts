// src/app/api/console/events/[eventId]/issue-boxoffice/route.ts
/*
POST /api/console/events/[eventId]/issue-boxoffice - Temporaneamente disabilitato
*/
import { fail } from "@/app/api/utils/errors";

export async function POST() {
  return fail("DISABLED", "Modulo Cassa & Ingressi temporaneamente disabilitato", 503);
}
