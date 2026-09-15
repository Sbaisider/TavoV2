/**
 * TS-0.1 — Misura la latenza aggiunta da requireFreshAuth rispetto a requireAuth.
 *
 * requireFreshAuth è l'unica differenza introdotta sulle route club (live-tables,
 * serata-stream, ecc.): il delta dei guard è quindi la latenza aggiunta per
 * richiesta. Misura tre percorsi: requireAuth (baseline), requireFreshAuth con
 * sessione password (1 query utente), requireFreshAuth con sessione PIN
 * (query utente + query device).
 *
 * Lavora su una COPIA temporanea del database (mai su data/sqlite.db) con un
 * utente e un device effimeri creati nella copia.
 *
 * Uso: pnpm exec tsx scripts/bench-fresh-auth.ts
 */
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";

const sourceDb = process.env.BENCH_SOURCE_DB ?? path.join(process.cwd(), "data", "sqlite.db");
if (!existsSync(sourceDb)) {
  console.error(`DB sorgente non trovato: ${sourceDb}`);
  process.exit(1);
}
const benchDb = path.join(tmpdir(), `tavo-bench-fresh-auth-${process.pid}.db`);
copyFileSync(sourceDb, benchDb);
for (const suffix of ["-wal", "-shm"]) {
  const sidecar = `${sourceDb}${suffix}`;
  if (existsSync(sidecar)) copyFileSync(sidecar, `${benchDb}${suffix}`);
}
process.env.DATABASE_URL = `file:${benchDb}`;

type Stats = { mean: number; p50: number; p95: number };

function stats(samplesMs: number[]): Stats {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
    p50: pick(0.5),
    p95: pick(0.95),
  };
}

async function measure(label: string, fn: () => Promise<unknown>, iterations = 500): Promise<Stats> {
  for (let i = 0; i < 50; i++) await fn(); // warmup
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    await fn();
    samples.push(performance.now() - t0);
  }
  const s = stats(samples);
  console.log(
    `${label.padEnd(42)} mean ${s.mean.toFixed(3)} ms · p50 ${s.p50.toFixed(3)} ms · p95 ${s.p95.toFixed(3)} ms`
  );
  return s;
}

async function main(): Promise<void> {
  // Import dinamici DOPO aver puntato DATABASE_URL alla copia.
  const { db } = await import("@/db");
  const schema = await import("@/db/schema");
  const { createSessionToken, getCookieName, requireAuth } = await import("@/lib/auth");
  const { requireFreshAuth } = await import("@/lib/auth-guards");

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();
  const tenantId = crypto.randomUUID();
  const deviceId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    email: `bench-${userId.slice(0, 8)}@bench.local`,
    passwordHash: "x",
    displayName: "Bench User",
    createdAt: now,
  });
  await db.insert(schema.tenants).values({
    id: tenantId,
    name: "Bench Club",
    slug: `bench-${tenantId.slice(0, 8)}`,
    type: "club",
    status: "active",
    plan: "test",
    createdAt: now,
  });
  await db.insert(schema.devices).values({
    id: deviceId,
    tenantId,
    name: "Bench Kiosk",
    createdByUserId: userId,
    createdAt: Date.now(),
    revokedAt: null,
  });

  const base = { uid: userId, userId, email: "bench@bench.local", name: "Bench", tenantId, role: "owner" };
  const passwordToken = await createSessionToken(base);
  const pinToken = await createSessionToken({ ...base, via: "pin", deviceId });
  const reqFor = (token: string) =>
    new Request("http://localhost/api/club/bench/live-tables", {
      headers: { cookie: `${getCookieName()}=${encodeURIComponent(token)}` },
    });

  console.log(`DB copia: ${benchDb}\nIterazioni: 500 (dopo 50 di warmup)\n`);
  const baseline = await measure("requireAuth (baseline, solo JWT)", () => requireAuth(reqFor(passwordToken)));
  const fresh = await measure("requireFreshAuth (password, +1 query utente)", () =>
    requireFreshAuth(reqFor(passwordToken))
  );
  const freshPin = await measure("requireFreshAuth (PIN, +utente +device)", () =>
    requireFreshAuth(reqFor(pinToken))
  );

  console.log(
    `\nLatenza aggiunta per richiesta (mean): password +${(fresh.mean - baseline.mean).toFixed(3)} ms · PIN +${(
      freshPin.mean - baseline.mean
    ).toFixed(3)} ms`
  );
  console.log(
    `Latenza aggiunta per richiesta (p95):  password +${(fresh.p95 - baseline.p95).toFixed(3)} ms · PIN +${(
      freshPin.p95 - baseline.p95
    ).toFixed(3)} ms`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        rmSync(`${benchDb}${suffix}`, { force: true });
      } catch {
        /* best effort */
      }
    }
  });
