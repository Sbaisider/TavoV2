// src/app/api/utils/errors.ts
/*
Modulo condiviso per risposte API e error handling

Uso:
  import { respond, fail, HttpError } from "@/app/api/utils/errors";
  
  // Successo
  return respond({ data: "..." }, 200);
  
  // Errore
  return fail("ERROR_CODE", "Messaggio errore", 400);
  
  // HttpError custom
  throw new HttpError(404, "NOT_FOUND", "Risorsa non trovata");
*/
import { NextResponse } from "next/server";

type Meta = {
  durationMs?: number;
};

/**
 * Serialize a date-like value to ISO string for API responses. Never throws.
 * Handles Date, string (passthrough), number (timestamp), null, undefined.
 */
export function toIsoDate(d: Date | string | number | null | undefined): string | null {
  if (d == null) return null;
  if (typeof d === "string") return d;
  if (typeof d === "number") {
    try { return new Date(d).toISOString(); } catch { return null; }
  }
  if (d instanceof Date) return d.toISOString();
  try { return new Date(d as unknown as number).toISOString(); } catch { return null; }
}

/**
 * Classe per errori HTTP custom
 */
export class HttpError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = "HttpError";
  }
}

/**
 * Risposta di successo API
 * @param data Dati da ritornare
 * @param status Status code HTTP (default: 200)
 * @param meta Metadati opzionali (es. durata in ms, solo in dev)
 * @returns NextResponse con formato { ok: true, data, requestId, ...(meta in dev) }
 */
export function respond(data: unknown, status: number = 200, meta?: Meta): NextResponse {
  const requestId = crypto.randomUUID();

  if (process.env.NODE_ENV === "development" && meta?.durationMs !== undefined) {
    // Log compatto con requestId e durata
    console.log(
      `[API] OK status=${status} requestId=${requestId} durationMs=${meta.durationMs.toFixed(1)}`
    );
  }

  const body: any = {
    ok: true,
    data,
    requestId,
  };

  if (process.env.NODE_ENV === "development" && meta?.durationMs !== undefined) {
    body.durationMs = meta.durationMs;
  }

  return NextResponse.json(
    body,
    { status }
  );
}

/**
 * Risposta di errore API
 * @param code Codice errore (es: "UNAUTHORIZED", "NOT_FOUND")
 * @param message Messaggio errore
 * @param status Status code HTTP (default: 400)
 * @param meta Metadati opzionali (es. durationMs, details per error)
 * @returns NextResponse con formato { ok: false, error: { code, message, details? }, requestId }
 */
export function fail(code: string, message: string, status: number = 400, meta?: Meta & { details?: unknown }): NextResponse {
  const requestId = crypto.randomUUID();

  if (process.env.NODE_ENV === "development" && meta?.durationMs !== undefined) {
    console.warn(
      `[API] FAIL status=${status} code=${code} requestId=${requestId} durationMs=${meta.durationMs.toFixed(1)}`
    );
  }

  const error: { code: string; message: string; details?: unknown } = { code, message };
  if (meta?.details !== undefined) error.details = meta.details;

  const body: any = {
    ok: false,
    error,
    requestId,
  };

  if (process.env.NODE_ENV === "development" && meta?.durationMs !== undefined) {
    body.durationMs = meta.durationMs;
  }

  return NextResponse.json(
    body,
    { status }
  );
}
