/**
 * Rate limiting in-memory a sliding window (F8 I.1, 2026-06-12).
 *
 * Adatto al deploy attuale: istanza Node singola con SQLite locale. Quando si
 * passerà a deploy multi-istanza servirà un backend condiviso (Redis) — la
 * firma di checkRateLimit è pensata per restare identica.
 *
 * Complementare al lockout per-account di auth.service (failed_login_count):
 * questo limita per IP/chiave arbitraria PRIMA di toccare il DB, contro
 * brute-force distribuiti su molte email e spam di signup.
 */

type Bucket = {
  /** Timestamp (ms) delle richieste nella finestra corrente. */
  hits: number[];
};

const buckets = new Map<string, Bucket>();

/** Pulizia lazy: ogni N check, elimina i bucket completamente scaduti. */
let checksSinceSweep = 0;
const SWEEP_EVERY = 500;

function sweep(nowMs: number, windowMs: number): void {
  for (const [key, bucket] of buckets) {
    const alive = bucket.hits.some((t) => nowMs - t < windowMs);
    if (!alive) buckets.delete(key);
  }
}

export type RateLimitOptions = {
  /** Richieste ammesse nella finestra. */
  limit: number;
  /** Ampiezza finestra in ms. */
  windowMs: number;
};

export type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

/**
 * Registra un hit per `key` e dice se la richiesta è ammessa.
 * Sliding window esatta sui timestamp (le finestre piccole tengono
 * gli array corti: limit tipico < 20).
 */
export function checkRateLimit(key: string, opts: RateLimitOptions): RateLimitResult {
  const nowMs = Date.now();

  checksSinceSweep += 1;
  if (checksSinceSweep >= SWEEP_EVERY) {
    checksSinceSweep = 0;
    sweep(nowMs, opts.windowMs);
  }

  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { hits: [] };
    buckets.set(key, bucket);
  }

  bucket.hits = bucket.hits.filter((t) => nowMs - t < opts.windowMs);

  if (bucket.hits.length >= opts.limit) {
    const oldest = bucket.hits[0]!;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + opts.windowMs - nowMs) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  bucket.hits.push(nowMs);
  return { allowed: true, remaining: opts.limit - bucket.hits.length };
}

/** Solo per test: svuota lo stato. */
export function resetRateLimits(): void {
  buckets.clear();
  checksSinceSweep = 0;
}

/** IP del client dietro eventuale proxy (stessa logica di readContext in auth). */
export function clientIpFromHeaders(headers: Headers): string {
  const xfwd = headers.get("x-forwarded-for");
  const ip = xfwd ? xfwd.split(",")[0]?.trim() : headers.get("x-real-ip");
  return ip || "unknown";
}

/** Preset condivisi: un punto solo da ritoccare. */
export const RATE_LIMITS = {
  /** Login: 10/min per IP (il lockout per-account fa il resto). */
  loginPerIp: { limit: 10, windowMs: 60_000 },
  /** Login: 5/min per coppia IP+email (mirato, finestra corta). */
  loginPerIpEmail: { limit: 5, windowMs: 60_000 },
  /** Signup: 5 per 10 minuti per IP. */
  signupPerIp: { limit: 5, windowMs: 600_000 },
  /** Password forgot: 3 per 15 minuti per IP+email (le email costano). */
  passwordForgotPerIpEmail: { limit: 3, windowMs: 900_000 },
  /** 2FA verify: 10/min per IP (anti brute-force distribuito sui challenge). */
  twoFaVerifyPerIp: { limit: 10, windowMs: 60_000 },
  /** 2FA verify: 5 tentativi per singolo challenge (TOTP 6 cifre + recovery code). */
  twoFaVerifyPerChallenge: { limit: 5, windowMs: 300_000 },
  /** Iscrizioni pubbliche a liste PR: 10/min per IP (anti-spam guest). */
  publicPrEntryPerIp: { limit: 10, windowMs: 60_000 },
  /** Sblocco PIN operatore: 5 tentativi per device+operatore in 5 min (oltre al lockout DB). */
  pinUnlock: { limit: 5, windowMs: 300_000 },
  /** AI Gateway (TS-2.1): 20 chiamate/min per tenant+task — l'OCR interattivo ne usa 1-2. */
  aiPerTenantTask: { limit: 20, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitOptions>;
