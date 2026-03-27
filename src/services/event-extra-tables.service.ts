import * as eventsRepo from "@/repos/events.repo";
import * as eventExtraTablesRepo from "@/repos/event-extra-tables.repo";
import * as liveContext from "@/services/events/live-context.service";

export type CreateEventExtraTableInput = {
  name: string;
  capacity?: number;
  zone?: string | null;
};

export async function listEventExtraTablesForEvent(
  tenantId: string,
  eventId: string
): Promise<
  | { ok: true; tables: Awaited<ReturnType<typeof eventExtraTablesRepo.listByEventId>> }
  | { ok: false; code: string; message: string }
> {
  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenantId) {
    return { ok: false, code: "EVENT_NOT_FOUND", message: "Evento non trovato" };
  }
  const tables = await eventExtraTablesRepo.listByEventId(eventId);
  return { ok: true, tables };
}

export async function createEventExtraTable(
  tenantId: string,
  eventId: string,
  input: CreateEventExtraTableInput
): Promise<
  | { ok: true; table: NonNullable<Awaited<ReturnType<typeof eventExtraTablesRepo.getById>>> }
  | { ok: false; code: string; message: string }
> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, code: "VALIDATION_ERROR", message: "Il nome è obbligatorio" };
  }

  const gate = await liveContext.requireEventOperableForSerata(tenantId, eventId);
  if (!gate.ok) {
    return { ok: false, code: gate.code, message: gate.message };
  }

  const existing = await eventExtraTablesRepo.listByEventId(eventId);
  const maxSort = existing.reduce((m, r) => Math.max(m, r.sortOrder), -1);

  const cap =
    input.capacity !== undefined && Number.isFinite(input.capacity) && input.capacity >= 0
      ? Math.round(input.capacity)
      : 4;

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await eventExtraTablesRepo.create({
    id,
    tenantId,
    eventId,
    name,
    capacity: cap,
    zone: input.zone?.trim() || null,
    sortOrder: maxSort + 1,
    createdAt: now,
    updatedAt: now,
  });

  const table = await eventExtraTablesRepo.getById(id);
  if (!table) {
    return { ok: false, code: "CREATE_FAILED", message: "Creazione non riuscita" };
  }
  return { ok: true, table };
}

export type PatchEventExtraTableInput = {
  name?: string;
  capacity?: number;
  zone?: string | null;
  mapCanvasX?: number | null;
  mapCanvasY?: number | null;
  mapCanvasW?: number | null;
  mapCanvasH?: number | null;
  mapCanvasRotation?: number | null;
};

/**
 * Aggiorna metadati / overlay mappa (coordinate canvas piantina serata; non modifica la piantina standard sede).
 */
export async function patchEventExtraTable(
  tenantId: string,
  extraTableId: string,
  input: PatchEventExtraTableInput
): Promise<
  | { ok: true; table: NonNullable<Awaited<ReturnType<typeof eventExtraTablesRepo.getById>>> }
  | { ok: false; code: string; message: string }
> {
  const row = await eventExtraTablesRepo.getByIdAndTenantId(extraTableId, tenantId);
  if (!row) {
    return { ok: false, code: "NOT_FOUND", message: "Tavolo extra non trovato" };
  }

  const gate = await liveContext.requireEventOperableForSerata(tenantId, row.eventId);
  if (!gate.ok) {
    return { ok: false, code: gate.code, message: gate.message };
  }

  const now = new Date().toISOString();
  const patch: Parameters<typeof eventExtraTablesRepo.update>[1] = { updatedAt: now };

  if (input.name !== undefined) {
    const n = input.name.trim();
    if (!n) return { ok: false, code: "VALIDATION_ERROR", message: "Il nome non può essere vuoto" };
    patch.name = n;
  }
  if (input.capacity !== undefined) {
    patch.capacity =
      Number.isFinite(input.capacity) && input.capacity >= 0 ? Math.round(input.capacity) : row.capacity;
  }
  if (input.zone !== undefined) patch.zone = input.zone?.trim() || null;
  if (input.mapCanvasX !== undefined) patch.mapCanvasX = input.mapCanvasX;
  if (input.mapCanvasY !== undefined) patch.mapCanvasY = input.mapCanvasY;
  if (input.mapCanvasW !== undefined) patch.mapCanvasW = input.mapCanvasW;
  if (input.mapCanvasH !== undefined) patch.mapCanvasH = input.mapCanvasH;
  if (input.mapCanvasRotation !== undefined) patch.mapCanvasRotation = input.mapCanvasRotation;

  await eventExtraTablesRepo.update(extraTableId, patch);
  const table = await eventExtraTablesRepo.getById(extraTableId);
  if (!table) {
    return { ok: false, code: "INTERNAL", message: "Aggiornamento non recuperato" };
  }
  return { ok: true, table };
}

export async function deleteEventExtraTable(
  tenantId: string,
  extraTableId: string
): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const row = await eventExtraTablesRepo.getByIdAndTenantId(extraTableId, tenantId);
  if (!row) {
    return { ok: false, code: "NOT_FOUND", message: "Tavolo extra non trovato" };
  }

  const gate = await liveContext.requireEventOperableForSerata(tenantId, row.eventId);
  if (!gate.ok) {
    return { ok: false, code: gate.code, message: gate.message };
  }

  await eventExtraTablesRepo.remove(extraTableId);
  return { ok: true };
}
