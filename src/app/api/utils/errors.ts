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
 * @returns NextResponse con formato { ok: true, data, requestId }
 */
export function respond(data: unknown, status: number = 200): NextResponse {
  const requestId = crypto.randomUUID();
  return NextResponse.json(
    {
      ok: true,
      data,
      requestId,
    },
    { status }
  );
}

/**
 * Risposta di errore API
 * @param code Codice errore (es: "UNAUTHORIZED", "NOT_FOUND")
 * @param message Messaggio errore
 * @param status Status code HTTP (default: 400)
 * @returns NextResponse con formato { ok: false, error: { code, message }, requestId }
 */
export function fail(code: string, message: string, status: number = 400): NextResponse {
  const requestId = crypto.randomUUID();
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
      },
      requestId,
    },
    { status }
  );
}
