import Link from "next/link";
import styles from "../admin.module.css";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, isNull, eq, asc } from "drizzle-orm";

/** Console tenant (TS-1.1): stato, piano e moduli di ogni tenant. Dati sempre freschi. */
export const dynamic = "force-dynamic";

export default async function AdminTenantsPage() {
  const tenants = await db.query.tenants.findMany({ orderBy: asc(schema.tenants.createdAt) });
  const moduleRows = await db.query.tenantModules.findMany({
    where: isNull(schema.tenantModules.deletedAt),
    columns: { tenantId: true, moduleKey: true, status: true },
  });
  const modulesByTenant = new Map<string, string[]>();
  for (const m of moduleRows) {
    if (m.status !== "active" && m.status !== "trial") continue;
    const list = modulesByTenant.get(m.tenantId) ?? [];
    list.push(m.moduleKey);
    modulesByTenant.set(m.tenantId, list);
  }

  return (
    <main>
      <h1 className={styles.pageTitle}>Tenant</h1>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Slug</th>
              <th>Tipo</th>
              <th>Stato</th>
              <th>Piano</th>
              <th>Moduli attivi</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tenants.length === 0 ? (
              <tr>
                <td colSpan={7} className={styles.emptyState}>Nessun tenant.</td>
              </tr>
            ) : (
              tenants.map((t) => (
                <tr key={t.id}>
                  <td className={styles.tdStrong}>{t.name}</td>
                  <td className={styles.tdMono}>{t.slug}</td>
                  <td className={styles.tdMuted}>{t.type}</td>
                  <td>{t.status}</td>
                  <td className={styles.tdMono}>{t.plan}</td>
                  <td className={styles.tdMuted}>
                    {(modulesByTenant.get(t.id) ?? []).sort().join(", ") || "—"}
                  </td>
                  <td>
                    <Link href={`/app/admin/tenants/${t.id}`} className="nav-link">
                      Gestisci
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
