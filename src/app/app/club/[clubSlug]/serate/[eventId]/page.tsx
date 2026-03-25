import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES, RESERVATION_CREATE_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as formatsRepo from "@/repos/formats.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import { db } from "@/db";
import { locations } from "@/db/schema";
import { eq } from "drizzle-orm";
import { EventDetailClient } from "./EventDetailClient";
import { EventTavoliSection } from "./EventTavoliSection";
import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string; eventId: string }> };

export default async function SerateDetailPage({ params }: Props) {
  const { clubSlug, eventId } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) notFound();

  const [format, locationRow] = await Promise.all([
    event.formatId ? formatsRepo.getById(event.formatId) : null,
    event.locationId
      ? db.query.locations.findFirst({
          where: eq(locations.id, event.locationId),
          columns: { name: true },
        })
      : null,
  ]);

  const locationName = locationRow?.name ?? null;

  const listRes = await reservationsService.listReservations(tenant.id, event.id);
  const reservations = listRes.ok ? listRes.reservations : [];
  const reservationsIntegritySummary = listRes.ok ? listRes.integritySummary : null;
  const tables = await venueTablesRepo.listByTenantId(tenant.id);

  const canManage = SERATA_OPERATIONAL_ROLES.includes(ctx.membership.role as (typeof SERATA_OPERATIONAL_ROLES)[number]);
  const canManageTavoli = RESERVATION_CREATE_ROLES.includes(ctx.membership.role as (typeof RESERVATION_CREATE_ROLES)[number]);

  return (
    <>
      <p style={{ marginBottom: "var(--space-4)" }}>
        <Link href={`/app/club/${clubSlug}/serate`} className="nav-link" style={{ fontSize: 14 }}>
          ← Torna alle Serate
        </Link>
      </p>
      <h1 className={`h1 ${styles.pageTitle}`}>{event.name}</h1>
      <EventDetailClient
        event={event}
        format={format ? { id: format.id, name: format.name, description: format.description } : null}
        locationName={locationName}
        clubSlug={clubSlug}
        canManage={canManage}
      />
      <EventTavoliSection
        clubSlug={clubSlug}
        eventId={event.id}
        reservationsIntegritySummary={reservationsIntegritySummary}
        initialReservations={reservations}
        tables={tables}
        canManage={canManageTavoli}
      />
    </>
  );
}
