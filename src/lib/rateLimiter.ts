// src/lib/rateLimiter.ts
//
// [SCHELETRO, NON PRONTO PER PRODUZIONE]
// In-memory rate limiter: va bene per dev / singolo pod.
// In produzione usarlo con uno storage condiviso (es. Redis).

type Bucket = {
  count: number;
  firstHit: number; // ms epoch
};

const buckets = new Map<string, Bucket>();

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterMs: number };

export function checkRateLimit(options: {
  key: string;       // es: ip+username
  limit: number;     // max richieste
  windowMs: number;  // finestra (ms)
}): RateLimitResult {
  const now = Date.now();
  const { key, limit, windowMs } = options;

  const b = buckets.get(key);

  if (!b) {
    buckets.set(key, { count: 1, firstHit: now });
    return { ok: true };
  }

  const elapsed = now - b.firstHit;

  if (elapsed > windowMs) {
    // nuova finestra
    b.count = 1;
    b.firstHit = now;
    return { ok: true };
  }

  if (b.count >= limit) {
    const retryAfterMs = windowMs - elapsed;
    return { ok: false, retryAfterMs };
  }

  b.count += 1;
  return { ok: true };
}
