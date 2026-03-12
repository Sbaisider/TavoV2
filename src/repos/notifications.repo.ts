import { sqliteDb, dbPathForLogging } from "@/db";

export type NotificationRow = {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string | null;
  metaJson: string | null;
  readAt: string | null;
  createdAt: string;
};

/**
 * List notifications for a user. Uses sqliteDb so reads see the same DB as approveRequest/rejectRequest writes.
 */
export function listByUserId(userId: string, unreadOnly = false): NotificationRow[] {
  if (process.env.NODE_ENV !== "production") {
    console.log("[notifications.repo] listByUserId using sqliteDb, path:", dbPathForLogging, "userId:", userId, "unreadOnly:", unreadOnly);
  }
  const sql = unreadOnly
    ? `SELECT id, user_id AS userId, type, title, body, meta_json AS metaJson, read_at AS readAt, created_at AS createdAt
       FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY created_at DESC`
    : `SELECT id, user_id AS userId, type, title, body, meta_json AS metaJson, read_at AS readAt, created_at AS createdAt
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC`;
  const rows = sqliteDb.prepare(sql).all(userId) as NotificationRow[];
  if (process.env.NODE_ENV !== "production") {
    console.log("[notifications.repo] listByUserId returned", rows.length, "notifications");
  }
  return rows;
}

/**
 * Mark a notification as read. Uses sqliteDb for consistency with notification writes.
 */
export function markRead(id: string, userId: string): void {
  const ts = new Date().toISOString();
  sqliteDb.prepare("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?").run(ts, id, userId);
}
