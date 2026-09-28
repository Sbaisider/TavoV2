import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { ClubFloorplanEditor } from "@/components/floor-plan/ClubFloorplanEditor";
import styles from "@/modules/club/ui/club.module.css";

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

  const [objects, tables] = await Promise.all([
    floorplanObjectsRepo.listByFloorplanId(floorplanId),
    venueTablesRepo.listByFloorplanId(floorplanId),
  ]);

  return (
    <>
      <p style={{ marginBottom: "var(--space-4)" }}>
        <Link
          href={`/app/club/${clubSlug}/piantine`}
          className="nav-link"
          style={{ fontSize: 14 }}
        >
          ← Indietro
        </Link>
      </p>
      <h1 className={`h1 ${styles.pageTitle}`} style={{ marginBottom: "var(--space-6)" }}>
        {floorplan.name}
      </h1>
      <ClubFloorplanEditor
        clubSlug={clubSlug}
        floorplanId={floorplanId}
        tenantId={tenant.id}
        width={floorplan.width}
        height={floorplan.height}
        initialObjects={objects}
        initialTables={tables}
        canEdit={false}
      />
    </>
  );
}
