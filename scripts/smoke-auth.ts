/**
 * Smoke test: POST /api/auth/login with admin credentials.
 * Reads SMOKE_TEST_PASSWORD from env. Run after setup:local and with dev server up.
 * Usage: pnpm smoke:auth  OR  pnpm tsx scripts/smoke-auth.ts
 */
import "dotenv/config";

const BASE = process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const LOGIN_URL = `${BASE.replace(/\/$/, "")}/api/auth/login`;
const ADMIN_USER = "admin";
const PASSWORD = process.env.SMOKE_TEST_PASSWORD || "Admin123!";

async function main() {
  console.log("Smoke test: auth login");
  console.log("  URL:", LOGIN_URL);
  console.log("  usernameOrEmail:", ADMIN_USER);

  if (!PASSWORD) {
    console.error("❌ SMOKE_TEST_PASSWORD not set in .env");
    process.exit(1);
  }

  try {
    const res = await fetch(LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usernameOrEmail: ADMIN_USER,
        password: PASSWORD,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error("❌ Login failed:", res.status, data);
      process.exit(1);
    }

    if (data.ok !== true) {
      console.error("❌ Response ok !== true:", data);
      process.exit(1);
    }

    if (data.requestId != null) {
      console.log("  requestId:", data.requestId);
    }
    console.log("\n✔ Auth smoke test passed.");
  } catch (e) {
    console.error("❌ Request failed:", (e as Error).message);
    console.error("   Is the dev server running? pnpm dev");
    process.exit(1);
  }
}

main();
