import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { listListsForEvent } from "@/services/pr.service";
import { ListePrClient, type ListaEventOption, type PrListRow } from "./ListePrClient";

type Props = {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ serata?: string }>;
};

/**
 * Liste PR della serata (F6): gestione liste, approvazione iscrizioni,
 * aggiunta ospiti e check-in ingresso (cassa con codice/QR).
 * Serate visibili: aperta in testa, poi programmate, poi chiuse (storico).
 */
export default async function ClubListePage({ params, searchParams }: Props) {
  const { clubSlug } = await params;
  const { serata } = await searchParams;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();
  const canManage = requireApproverRole(ctx.membership.role);

  const allEvents = await eventsRepo.listByTenantId(tenant.id);
  const relevant = allEvents.filter(
    (e) => e.status === "open" || e.status === "scheduled" || e.status === "closed"
  );
  const sorted = [
    ...relevant.filter((e) => e.status === "open"),
    ...relevant.filter((e) => e.status === "scheduled"),
    ...relevant.filter((e) => e.status === "closed"),
  ];

  const eventOptions: ListaEventOption[] = sorted.map((e) => ({
    id: e.id,
    name: e.name,
    status: e.status,
    dateLabel: new Date(e.dateStart).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Europe/Rome",
    }),
  }));

  const selectedEvent = sorted.find((e) => e.id === serata) ?? sorted[0] ?? null;
  const lists: PrListRow[] = selectedEvent
    ? (await listListsForEvent(tenant.id, selectedEvent.id)).map((l) => ({
        id: l.id,
        name: l.name,
        visibility: l.visibility,
        counts: l.counts,
      }))
    : [];

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Liste</h1>
      <p className={styles.pageDesc}>
        Liste PR della serata: iscrizioni, approvazioni e check-in all&apos;ingresso.
      </p>
      <ListePrClient
        clubSlug={clubSlug}
        events={eventOptions}
        selectedEventId={selectedEvent?.id ?? null}
        initialLists={lists}
        canManage={canManage}
        serataIsOpen={selectedEvent?.status === "open"}
      />
    </main>
  );
}
