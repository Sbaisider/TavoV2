import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { ClubFloorplanEditor } from "@/components/floor-plan/ClubFloorplanEditor";
import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string; floorplanId: string }> };

export default async function PiantinaEditorPage({ params }: Props) {
  const session = await requireSession();
  const { clubSlug, floorplanId } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const floorplan = await floorplansRepo.getByIdAndTenantId(floorplanId, tenant.id);
  if (!floorplan) notFound();

  const canEdit = FLOORPLAN_CONFIG_ROLES.includes(
    ctx.membership.role as (typeof FLOORPLAN_CONFIG_ROLES)[number]
  );

  const [objects, tables] = await Promise.all([
    floorplanObjectsRepo.listByFloorplanId(floorplanId),
    venueTablesRepo.listByFloorplanId(floorplanId),
  ]);

  return (
    <>
      <div style={{ marginBottom: "var(--space-3)" }}>
        <Link
          href={`/app/club/${clubSlug}/piantine`}
          className="btn small"
        >
          ← Torna alle piantine
        </Link>
      </div>
      <h1 className={`h1 ${styles.pageTitle}`}>{floorplan.name}</h1>
      <p className={styles.pageDesc}>
        Base strutturale (dal template) in sola lettura. Aggiungi e modifica tavoli, etichette e ostacoli.
      </p>
      <ClubFloorplanEditor
        clubSlug={clubSlug}
        floorplanId={floorplanId}
        tenantId={tenant.id}
        width={floorplan.width}
        height={floorplan.height}
        initialObjects={objects}
        initialTables={tables}
        canEdit={canEdit}
      />
    </>
  );
}
