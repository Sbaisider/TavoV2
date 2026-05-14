import styles from "../admin.module.css";
import { sqliteDb } from "@/db";
import { AdminUsersList, type UserRow } from "./AdminUsersList";

/** Sempre dati freschi — la lista utenti deve riflettere lo stato corrente. */
export const dynamic = "force-dynamic";

function fetchUsers(): UserRow[] {
  try {
    // Esclude i platform admin: la lista mostra solo utenti "finali" della piattaforma.
    const stmt = sqliteDb.prepare(`
      SELECT
        u.id                AS id,
        u.display_name      AS displayName,
        u.email             AS email,
        u.email_verified_at AS emailVerifiedAt,
        u.created_at        AS createdAt,
        (
          SELECT t.name
          FROM memberships m
          INNER JOIN tenants t ON t.id = m.tenant_id
          WHERE m.user_id = u.id
            AND t.type = 'club'
            AND m.revoked_at IS NULL
          ORDER BY m.created_at ASC
          LIMIT 1
        ) AS clubName
      FROM users u
      WHERE NOT EXISTS (
        SELECT 1 FROM platform_admins pa WHERE pa.user_id = u.id
      )
      ORDER BY u.created_at DESC
    `);
    return stmt.all() as UserRow[];
  } catch {
    return [];
  }
}

export default function AdminUsersPage() {
  const items = fetchUsers();

  return (
    <>
      <h1 className={styles.pageTitle}>Utenti</h1>
      <div className={styles.sectionStack}>
        <AdminUsersList items={items} />
      </div>
    </>
  );
}
