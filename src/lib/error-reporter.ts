import fs from "fs";
import path from "path";

/**
 * Sink errori centralizzato (H6).
 *
 * Ordine di reporting per ogni errore:
 *   1. console.error (sempre) — JSON strutturato, raccolto dai log di processo.
 *   2. file sink data/errors.log (best-effort, JSON Lines) — saltato in test.
 *   3. Sentry — solo se SENTRY_DSN è valorizzato E `@sentry/nextjs` è installato.
 *
 * Sentry è opzionale: l'import è dietro un commento webpackIgnore così l'assenza del
 * pacchetto non rompe il build. Per attivarlo: `npm i @sentry/nextjs` + SENTRY_DSN.
 */

export type ErrorContext = {
  requestId?: string;
  route?: string;
  method?: string;
  userId?: string;
  tenantId?: string;
  extra?: Record<string, unknown>;
};

type SentryLike = {
  init?: (options: { dsn: string; tracesSampleRate?: number }) => void;
  captureException?: (error: unknown, hint?: { extra?: Record<string, unknown> }) => void;
};

// undefined = non ancora tentato; null = non disponibile; oggetto = caricato.
let sentry: SentryLike | null | undefined;

async function getSentry(): Promise<SentryLike | null> {
  if (sentry !== undefined) return sentry;
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) {
    sentry = null;
    return null;
  }
  try {
    const spec = "@sentry/nextjs";
    const mod = (await import(/* webpackIgnore: true */ spec)) as SentryLike;
    mod.init?.({ dsn, tracesSampleRate: 0 });
    sentry = mod;
  } catch {
    // Pacchetto non installato → resta sul sink console + file.
    sentry = null;
  }
  return sentry;
}

function sinkToFile(line: string): void {
  try {
    const dir = process.env.ERROR_LOG_DIR
      ? path.resolve(process.cwd(), process.env.ERROR_LOG_DIR)
      : path.resolve(process.cwd(), "data");
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "errors.log"), line + "\n");
  } catch {
    // Il sink non deve mai propagare.
  }
}

/** Normalizza qualunque valore lanciato in un Error. */
function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (typeof error === "string") return new Error(error);
  try {
    return new Error(JSON.stringify(error));
  } catch {
    return new Error(String(error));
  }
}

export async function reportError(error: unknown, context: ErrorContext = {}): Promise<void> {
  const err = toError(error);
  const record = {
    ts: new Date().toISOString(),
    level: "error" as const,
    message: err.message,
    stack: err.stack,
    ...context,
  };

  console.error("[error]", JSON.stringify(record));
  if (process.env.NODE_ENV !== "test") sinkToFile(JSON.stringify(record));

  const client = await getSentry();
  if (client?.captureException) {
    try {
      client.captureException(err, { extra: { ...context } });
    } catch {
      // ignora i fallimenti del trasporto Sentry
    }
  }
}
