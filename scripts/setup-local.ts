/**
 * One-shot local bootstrap: .env, Docker DB, migrations, admin seed.
 * Idempotent; safe on Windows PowerShell and Git CMD.
 * Run: pnpm tsx scripts/setup-local.ts  OR  pnpm setup:local
 */
import "dotenv/config";
import { spawnSync } from "child_process";
import { existsSync, copyFileSync, readFileSync, appendFileSync } from "fs";
import { join } from "path";
import { randomBytes } from "crypto";
import { Pool } from "pg";

const ROOT = join(process.cwd());
const ENV_PATH = join(ROOT, ".env");
const ENV_EXAMPLE_PATH = join(ROOT, ".env.example");
const DOCKER_COMPOSE_PATH = join(ROOT, "docker-compose.yml");

const DEFAULT_SMOKE_PASSWORD = "Admin123!";

function getDefaultDatabaseUrl(): string {
  if (!existsSync(DOCKER_COMPOSE_PATH)) {
    return "postgres://app_user:app_user_pwd@localhost:5432/tavo_dev";
  }
  try {
    const content = readFileSync(DOCKER_COMPOSE_PATH, "utf-8");
    const lines = content.split(/\r?\n/);
    let inDb = false;
    let inPorts = false;
    for (const line of lines) {
      if (/^\s*db:\s*$/.test(line)) inDb = true;
      else if (inDb && /^\s*\w+:/.test(line) && !line.trim().startsWith("ports")) inDb = false;
      if (inDb && /ports:\s*$/.test(line)) {
        inPorts = true;
        continue;
      }
      if (inPorts) {
        const m = line.match(/"(\d+):5432"/);
        if (m) return `postgres://app_user:app_user_pwd@localhost:${m[1]}/tavo_dev`;
        if (/^\s*\w+:/.test(line)) break;
      }
    }
  } catch (_) {}
  return "postgres://app_user:app_user_pwd@localhost:5432/tavo_dev";
}

function hasKeyInEnv(envContent: string, key: string): boolean {
  const line = envContent.split(/\r?\n/).find((l) => {
    const trimmed = l.trim();
    return trimmed.startsWith(key + "=") && !trimmed.startsWith("#");
  });
  return !!line;
}

function ensureEnvExists(): void {
  if (!existsSync(ENV_PATH)) {
    if (!existsSync(ENV_EXAMPLE_PATH)) {
      console.error("❌ .env.example not found. Cannot create .env.");
      process.exit(1);
    }
    copyFileSync(ENV_EXAMPLE_PATH, ENV_PATH);
    console.log("✔ .env created from .env.example");
  }

  let content = readFileSync(ENV_PATH, "utf-8");
  const toAppend: string[] = [];

  if (!hasKeyInEnv(content, "DATABASE_URL")) {
    toAppend.push(`\nDATABASE_URL=${getDefaultDatabaseUrl()}`);
  }
  if (!hasKeyInEnv(content, "JWT_SECRET")) {
    const secret = randomBytes(32).toString("hex");
    toAppend.push(`\nJWT_SECRET=${secret}`);
  }
  if (!hasKeyInEnv(content, "SMOKE_TEST_PASSWORD")) {
    toAppend.push(`\nSMOKE_TEST_PASSWORD=${DEFAULT_SMOKE_PASSWORD}`);
  }

  if (toAppend.length > 0) {
    appendFileSync(ENV_PATH, toAppend.join(""));
    console.log("✔ Required env keys ensured in .env");
  }

  // Reload so process.env is up to date for this process
  require("dotenv").config({ path: ENV_PATH });
}

function runDockerUp(): boolean {
  if (!existsSync(DOCKER_COMPOSE_PATH)) {
    console.log("ℹ No docker-compose.yml found; skipping Docker start.");
    return true;
  }

  console.log("Starting Docker Compose...");
  const r = spawnSync("docker", ["compose", "up", "-d"], {
    cwd: ROOT,
    shell: true,
    stdio: "inherit",
  });

  if (r.status !== 0) {
    console.error("❌ Docker Compose failed. Is Docker installed and running?");
    console.error("   On Windows: start Docker Desktop and retry.");
    process.exit(1);
  }
  console.log("✔ Docker Compose up -d completed");
  return true;
}

function waitForDb(url: string, maxWaitMs: number): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      const pool = new Pool({ connectionString: url });
      pool
        .connect()
        .then((client) => {
          client.release();
          pool.end();
          resolve();
        })
        .catch(() => {
          pool.end().catch(() => {});
          if (Date.now() - start >= maxWaitMs) {
            reject(new Error("Database did not become reachable within " + maxWaitMs / 1000 + "s"));
            return;
          }
          setTimeout(tryConnect, 2000);
        });
    };
    tryConnect();
  });
}

function runMigrations(): void {
  console.log("Running migrations...");
  const r = spawnSync("pnpm", ["db:migrate"], {
    cwd: ROOT,
    shell: true,
    stdio: "inherit",
  });
  if (r.status !== 0) {
    console.error("❌ Migrations failed. Fix errors above and retry.");
    process.exit(1);
  }
  console.log("✔ Migrations completed");
}

async function main() {
  console.log("Tavò — Local bootstrap\n");

  ensureEnvExists();
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("❌ DATABASE_URL is still missing after setup.");
    process.exit(1);
  }

  runDockerUp();
  console.log("Waiting for database (up to 60s)...");
  try {
    await waitForDb(databaseUrl, 60_000);
  } catch (e) {
    console.error("❌", (e as Error).message);
    console.error("   Check that Postgres is running (e.g. docker compose up -d) and port matches .env.");
    process.exit(1);
  }
  console.log("✔ Database reachable");

  runMigrations();

  const smokePassword = process.env.SMOKE_TEST_PASSWORD || DEFAULT_SMOKE_PASSWORD;
  const { runSeedLocal } = await import("../src/lib/seed-local");
  await runSeedLocal(smokePassword);
  console.log("✔ Admin user and Demo tenant seeded");

  console.log("\n--- Setup complete. ---");
  console.log("Admin login: admin / (password from .env SMOKE_TEST_PASSWORD)");
  console.log("Open: http://localhost:3000/console/login\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
