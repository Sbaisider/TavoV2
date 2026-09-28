import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as menusService from "@/services/menus.service";
import { MenuPageClient } from "./MenuPageClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

/**
 * Pagina Menù — Ondata 2C (2026-06-02).
 *
 * Multi-menù per tenant (Modello B). Es. "Serata Normale" e "Serata Ospite" con
 * prezzi/voci diversi. Solo 1 menù attivo alla volta per club, enforced a DB.
 *
 * Il composer ordini legge SOLO il menù attivo: i prodotti non in menu_items
 * NON appaiono al cameriere. Il prezzo della riga ordine è snapshot da
 * menu_items.price_cents al momento dell'INSERT.
 */
export default async function MenuPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  // Carico tutti i menù NON archiviati: la pagina ha un selettore in cima.
  const menus = await menusService.listMenus(tenant.id, { includeArchived: false });
  // Il primo menù caricato dal client è quello attivo se esiste, altrimenti il primo della lista.
  const activeMenu = menus.find((m) => m.isActive) ?? null;

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Menù</h1>
      <p
        style={{
          margin: "calc(-1 * var(--space-2)) 0 var(--space-4)",
          color: "var(--muted)",
          fontSize: 13,
          maxWidth: "60rem",
        }}
      >
        Crea più menù (es. &quot;Serata Normale&quot;, &quot;Serata Ospite&quot;) con prezzi e
        prodotti diversi. Solo un menù può essere attivo per volta — il cameriere
        vede SOLO le voci del menù attivo nel composer ordini.
      </p>
      <div className={styles.clubTabContent}>
        <MenuPageClient
          clubSlug={clubSlug}
          canEdit={canEdit}
          initialMenus={menus}
          initialActiveMenuId={activeMenu?.id ?? null}
        />
      </div>
    </main>
  );
}
