/**
 * SOFT_LAUNCH — Rate limit applicativo in-memory per /api/auth/*.
 *
 * Implementazione lean: fixed-window per chiave (es. `login:ip:1.2.3.4`,
 * `login:email:foo@bar.it`), Map module-scoped, lazy cleanup. Zero
 * dipendenze esterne, zero env vars nuove.
 *
 * Cosa risolve: il sistema auth ha già il lockout per-account
 * (incrementFailedLogin + lockedUntil in auth.service), ma è bypassabile
 * con uno spray attack — un attaccante prova 1000 email diverse con
 * password comuni. Senza rate limit per IP, il sistema accetta tutto.
 *
 * Limiti noti per il soft launch:
 * - Multi-istanza serverless: ogni istanza ha la sua Map. Un attaccante
 *   sofisticato può spalmare richieste tra istanze. Per il traffico basso
 *   del soft launch è tollerabile.
 * - Cold start: la Map si resetta. Una raffica subito dopo cold start
 *   parte da zero. Accettabile.
 *
 * Per produzione vera (post-launch): valutare upstash/ratelimit + Redis
 * o il rate limit nativo del firewall hosting (Vercel WAF, Cloudflare).
 *
 * RIMOZIONE (quando il soft launch finisce):
 * - grep "SOFT_LAUNCH" nel repo → trovi le call-site in /api/auth/*
 * - cancellare le righe marcate + cancellare questo file
 * - vedi anche src/lib/preview.ts per la checklist completa soft launch
 */

export type RateLimitResult = {
  ok: boolean;
  /** Tentativi residui nella finestra corrente (informativo). */
  remaining: number;
  /** Secondi da aspettare prima del prossimo tentativo. 0 se ok=true. */
  retryAfterSec: number;
};

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
let cleanupCounter = 0;

function maybeCleanup(now: number) {
  // Cleanup lazy ogni ~200 chiamate per evitare growth illimitato della Map.
  if (++cleanupCounter % 200 !== 0) return;
  for (const [k, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(k);
  }
}

/**
 * Rate limit fixed-window per la chiave fornita.
 *
 * @param key      Identificatore unico (es. `login:ip:1.2.3.4`).
 * @param max      Tentativi max consentiti nella finestra.
 * @param windowMs Durata della finestra in millisecondi.
 */
export function rateLimit(key: string, max: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  maybeCleanup(now);

  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: max - 1, retryAfterSec: 0 };
  }
  if (b.count >= max) {
    return { ok: false, remaining: 0, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  }
  b.count++;
  return { ok: true, remaining: max - b.count, retryAfterSec: 0 };
}

/**
 * Estrae l'IP client dalle header standard (Vercel, Cloudflare, Nginx).
 * Fallback `"unknown"` quando l'IP non è ricavabile — così il rate limit
 * non viene saltato per richieste prive di header proxy.
 */
export function getClientIp(headers: Headers): string {
  const xfwd = headers.get("x-forwarded-for");
  if (xfwd) {
    const first = xfwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = headers.get("x-real-ip");
  if (real) return real.trim();
  return "unknown";
}
