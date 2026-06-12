import { notFound } from "next/navigation";
import styles from "../../club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import { compareClosedEvents, getEventAnalytics } from "@/services/event-analytics.service";
import { AnalyticsClient, type AnalyticsEventOption } from "./AnalyticsClient";

type Props = {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ serata?: string }>;
};

/**
 * Analytics serata v1 (F7): KPI prenotazioni/ordini/incasso + top prodotti +
 * breakdown zone per la serata selezionata. Tutto SSR; il client gestisce solo
 * il selector. Serate visibili: aperta (default) + chiuse.
 */
export default async function ClubAnalyticsPage({ params, searchParams }: Props) {
  const { clubSlug } = await params;
  const { serata } = await searchParams;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  // listByTenantId è ordinata per dateStart desc. Tengo aperte + chiuse:
  // draft/scheduled non hanno dati operativi, cancelled non interessa.
  const allEvents = await eventsRepo.listByTenantId(tenant.id);
  const relevant = allEvents.filter((e) => e.status === "open" || e.status === "closed");
  // Serata aperta in testa al selector (è quella che si guarda durante la serata).
  const sorted = [...relevant.filter((e) => e.status === "open"), ...relevant.filter((e) => e.status === "closed")];

  const eventOptions: AnalyticsEventOption[] = sorted.map((e) => ({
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
  const [analytics, comparison] = await Promise.all([
    selectedEvent ? getEventAnalytics(tenant.id, selectedEvent.id) : Promise.resolve(null),
    compareClosedEvents(tenant.id, 10),
  ]);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Analytics</h1>
      <p className={styles.pageDesc}>
        Numeri della serata: prenotazioni, ordini, incasso e prodotti più venduti.
      </p>
      <AnalyticsClient
        clubSlug={clubSlug}
        events={eventOptions}
        selectedEventId={selectedEvent?.id ?? null}
        analytics={analytics}
        comparison={comparison}
      />
    </main>
  );
}
