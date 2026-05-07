import Link from "next/link";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";
import styles from "../account.module.css";

const ROLE_LABELS: Record<string, string> = {
  owner: "Proprietario",
  admin: "Admin",
  manager: "Manager",
  staff: "Staff",
  cambusa: "Cambusa",
  cassa: "Cassa",
  pr: "PR",
  customer: "Customer",
};

function initials(name: string): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0]?.[0] ?? "").toUpperCase() || "?";
  return ((parts[0]?.[0] ?? "") + (parts[parts.length - 1]?.[0] ?? "")).toUpperCase();
}

export default async function LocaliPage() {
  const session = await requireSession();
  const memberships = await userTenantsRepo.findAllByUserId(session.uid);

  const enriched = await Promise.all(
    memberships.map(async (m) => {
      const tenant = await tenantsRepo.findById(m.tenantId);
      return { membership: m, tenant };
    })
  );

  const clubs = enriched.filter((x) => x.tenant?.type === "club");

  return (
    <>
      <header className={styles.contentHeader}>
        <span className={styles.contentEyebrow}>Locali e ruoli</span>
        <h1 className={styles.contentTitle}>I tuoi locali</h1>
        <p className={styles.contentLead}>
          Tutti i tenant a cui sei collegato e il ruolo che ricopri. Da qui apri direttamente lo shell del locale.
        </p>
      </header>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Locali collegati</h2>
            <p className={styles.cardDesc}>
              {clubs.length === 0
                ? "Non sei ancora collegato a nessun locale."
                : `${clubs.length} ${clubs.length === 1 ? "locale" : "locali"} collegati al tuo account.`}
            </p>
          </div>
        </div>

        {clubs.length === 0 ? (
          <div className={styles.actionsRow}>
            <Link href="/app/affiliazione" className={styles.btnPrimary}>
              Richiedi affiliazione
            </Link>
          </div>
        ) : (
          <div className={styles.tenantList}>
            {clubs.map(({ membership, tenant }) =>
              tenant ? (
                <Link key={tenant.id} href={`/app/club/${tenant.slug}`} className={styles.tenantRow}>
                  <span className={styles.tenantIcon} aria-hidden>
                    {initials(tenant.name)}
                  </span>
                  <span className={styles.tenantBody}>
                    <span className={styles.tenantName}>{tenant.name}</span>
                    <span className={styles.tenantRole}>
                      Ruolo: {ROLE_LABELS[membership.role] ?? membership.role}
                      {membership.scopeType === "LIMITED" ? " · accesso limitato" : ""}
                    </span>
                  </span>
                  <span className={styles.tenantArrow} aria-hidden>
                    →
                  </span>
                </Link>
              ) : null
            )}
          </div>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle}>Vuoi collegare un altro locale?</h2>
            <p className={styles.cardDesc}>
              Invia una richiesta di affiliazione per un nuovo locale: il team di Tavò la rivede e ti contatta.
            </p>
          </div>
        </div>
        <div className={styles.actionsRow}>
          <Link href="/app/affiliazione" className={styles.btnSecondary}>
            Nuova richiesta affiliazione
          </Link>
        </div>
      </section>
    </>
  );
}
