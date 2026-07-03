import { NextRequest, NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { idempotencyKeys } from "@/db/schema";
import { jsonErrorStructured } from "@/lib/api-response";

/**
 * Idempotenza per POST non idempotenti (H1–H3).
 *
 * Il client invia l'header `Idempotency-Key` (UUID generato lato client e riusato sui
 * retry). La prima richiesta esegue `produce()`, memorizza status + body della risposta
 * 2xx e li restituisce ai replay successivi con la stessa chiave. Senza header → nessun
 * dedup (retro-compatibile con i client che non lo inviano ancora).
 *
 * Concorrenza: il claim è una INSERT con UNIQUE(tenant, scope, key). Il secondo chiamante
 * concorrente fallisce la INSERT e riceve 409 finché il primo non completa.
 *
 * Vedi tabella `idempotency_keys` in src/db/schema.ts.
 */

const HEADER = "idempotency-key";

/** Un claim in_progress più vecchio di così è considerato orfano (handler crashato) e riusabile. */
const STALE_IN_PROGRESS_MS = 2 * 60 * 1000;

export type IdempotencyOptions = {
  /** Identificatore logico della route, es. "event-orders.walkin". */
  scope: string;
  /** Tenant proprietario; "" / null per route non tenant-scoped. */
  tenantId?: string | null;
  userId?: string | null;
  /** requestId della richiesta corrente (per i payload d'errore). */
  requestId: string;
  /** Body già parsato: usato per rilevare il riuso della chiave con payload diverso. */
  bodyForHash?: unknown;
};

function hashBody(body: unknown): string | null {
  if (body === undefined) return null;
  try {
    return createHash("sha256").update(JSON.stringify(body ?? null)).digest("hex");
  } catch {
    return null;
  }
}

function cachedResponse(statusCode: number, body: string): NextResponse {
  return new NextResponse(body, {
    status: statusCode,
    headers: { "content-type": "application/json", "idempotent-replay": "true" },
  });
}

function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  if (code === "SQLITE_CONSTRAINT_UNIQUE" || code === "SQLITE_CONSTRAINT_PRIMARYKEY") return true;
  const msg = err instanceof Error ? err.message : "";
  return /UNIQUE constraint failed/i.test(msg);
}

/**
 * Esegue `produce()` con semantica idempotente se la richiesta porta un Idempotency-Key.
 * `produce` deve restituire la NextResponse finale dell'handler (auth/validazione vanno
 * fatte PRIMA, fuori da qui, così girano a ogni chiamata).
 */
export async function withIdempotency(
  request: NextRequest,
  opts: IdempotencyOptions,
  produce: () => Promise<NextResponse>
): Promise<NextResponse> {
  const key = request.headers.get(HEADER)?.trim();
  if (!key) return produce();

  const tenantId = opts.tenantId ?? "";
  const requestHash = hashBody(opts.bodyForHash);
  const id = randomUUID();

  let claimed = false;
  try {
    await db.insert(idempotencyKeys).values({
      id,
      tenantId,
      scope: opts.scope,
      idemKey: key,
      userId: opts.userId ?? null,
      requestHash,
      statusCode: null,
      responseBody: null,
      state: "in_progress",
      createdAt: Date.now(),
      completedAt: null,
    });
    claimed = true;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }

  if (!claimed) {
    const rows = await db
      .select()
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.tenantId, tenantId),
          eq(idempotencyKeys.scope, opts.scope),
          eq(idempotencyKeys.idemKey, key)
        )
      )
      .limit(1);
    const existing = rows[0];

    // Riga sparita per una race → procedi senza dedup.
    if (!existing) return produce();

    // Stessa chiave, payload diverso → l'uso è errato, non servire una risposta sbagliata.
    if (existing.requestHash && requestHash && existing.requestHash !== requestHash) {
      return NextResponse.json(
        jsonErrorStructured(
          "IDEMPOTENCY_KEY_REUSE",
          "Idempotency-Key già usata con un payload diverso",
          opts.requestId
        ),
        { status: 422 }
      );
    }

    if (existing.state === "completed" && existing.statusCode != null && existing.responseBody != null) {
      return cachedResponse(existing.statusCode, existing.responseBody);
    }

    // in_progress: claim orfano (handler crashato) → libera e riesegui senza dedup.
    if (Date.now() - existing.createdAt > STALE_IN_PROGRESS_MS) {
      await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, existing.id));
      return produce();
    }

    // Richiesta gemella ancora in corso.
    return NextResponse.json(
      jsonErrorStructured("IDEMPOTENCY_IN_PROGRESS", "Richiesta identica già in corso", opts.requestId),
      { status: 409 }
    );
  }

  // Claim acquisito: esegui e memorizza l'esito.
  let response: NextResponse;
  try {
    response = await produce();
  } catch (err) {
    await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, id)).catch(() => {});
    throw err;
  }

  const status = response.status;
  if (status >= 200 && status < 300) {
    const bodyText = await response.clone().text();
    await db
      .update(idempotencyKeys)
      .set({ state: "completed", statusCode: status, responseBody: bodyText, completedAt: Date.now() })
      .where(eq(idempotencyKeys.id, id))
      .catch(() => {});
  } else {
    // Errore (4xx/5xx): libera la chiave così il client può ritentare.
    await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, id)).catch(() => {});
  }
  return response;
}
