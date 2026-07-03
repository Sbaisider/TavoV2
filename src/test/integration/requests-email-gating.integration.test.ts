/**
 * N1 — gating del canale email nel call site (requests.service.rejectRequest):
 * se l'utente ha disattivato l'email per la categoria, l'email NON parte.
 * Il mailer è mockato per catturare le chiamate.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

const mailbox = vi.hoisted(() => ({ rejection: 0, approval: 0 }));
vi.mock("@/lib/mailer", () => ({
  sendAffiliationRejectionEmail: async () => {
    mailbox.rejection++;
    return { sent: true };
  },
  sendAffiliationApprovalEmail: async () => {
    mailbox.approval++;
    return { sent: true };
  },
}));

import { db, sqliteDb } from "@/db";
import * as schema from "@/db/schema";
import { rejectRequest } from "@/services/requests.service";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("tavo-reservations-integration")) {
  throw new Error("Expected DATABASE_URL from vitest-setup (clone of data/sqlite.db).");
}

const nowIso = () => new Date().toISOString();
const uniqEmail = (p: string) => `${p}-${crypto.randomUUID()}@test.local`;
// L'email è fire-and-forget (non await nel service): lasciamo girare i microtask.
const flush = () => new Promise((r) => setTimeout(r, 30));

async function seedUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.users).values({
    id,
    email: uniqEmail("req"),
    passwordHash: "x",
    displayName: "Richiedente",
    createdAt: nowIso(),
    emailVerifiedAt: Date.now(),
  });
  return id;
}

async function seedPendingRequest(requestedByUserId: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(schema.accessRequests).values({
    id,
    type: "AFFILIATE_CLUB",
    status: "PENDING",
    requestedByUserId,
    targetTenantId: null,
    clubName: "Club Test",
    createdAt: nowIso(),
  });
  return id;
}

function setEmailPref(userId: string, email: boolean): void {
  const prefs = { club_activity: { email, push: true } };
  sqliteDb
    .prepare(
      `INSERT INTO user_notification_prefs (user_id, prefs_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET prefs_json = excluded.prefs_json, updated_at = excluded.updated_at`
    )
    .run(userId, JSON.stringify(prefs), nowIso());
}

describe("requests.service: gating email (N1)", () => {
  beforeEach(() => {
    mailbox.rejection = 0;
    mailbox.approval = 0;
  });

  it("club_activity.email OFF ⇒ rejectRequest NON invia l'email", async () => {
    const staffId = await seedUser();
    const userId = await seedUser();
    const reqId = await seedPendingRequest(userId);
    setEmailPref(userId, false);

    const res = await rejectRequest(staffId, reqId, "no");
    await flush();
    expect("ok" in res && res.ok).toBe(true);
    expect(mailbox.rejection).toBe(0);
  });

  it("email ON (default, nessuna pref) ⇒ rejectRequest invia l'email", async () => {
    const staffId = await seedUser();
    const userId = await seedUser();
    const reqId = await seedPendingRequest(userId);
    // nessuna riga prefs ⇒ default club_activity.email = true

    const res = await rejectRequest(staffId, reqId, "no");
    await flush();
    expect("ok" in res && res.ok).toBe(true);
    expect(mailbox.rejection).toBe(1);
  });
});
