import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import {
  compareClosedEvents,
  getEventAnalytics,
  getEventConsumptionStats,
  getEventLiveSnapshot,
  getEventOrdersStats,
  getEventPrPerformance,
  getEventTablePerformance,
  getRangeAnalytics,
} from "@/services/event-analytics.service";
import { listReconcilableOrdersForClosedEvent } from "@/services/event-orders.service";
import { listSavedViews } from "@/services/analytics-saved-views.service";
import { SERATA_OPERATIONAL_ROLES, FINANCE_READ_ROLES } from "@/lib/session";
import { AnalyticsClient, type AnalyticsEventOption } from "./AnalyticsClient";

type Props = {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ serata?: string; from?: string; to?: string }>;
};

/**
 * Analytics serata (F7 v1 + viste avanzate H): KPI prenotazioni/ordini/incasso,
 * top prodotti, zone, dashboard LIVE (serata aperta), performance PR, performance
 * tavoli, statistiche ordini, consumi magazzino, e intervallo date custom (AN6).
 * Tutto SSR; il client gestisce selettore serata, form intervallo e bridge SSE.
 */
export default async function ClubAnalyticsPage({ params, searchParams }: Props) {
  const { clubSlug } = await params;
  const { serata, from, to } = await searchParams;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  // TS-0.1: i dati finanziari sono riservati a FINANCE_READ_ROLES, anche in SSR
  // (stesso gate delle GET event-analytics/event-revenue, che rispondono 403).
  if (!(FINANCE_READ_ROLES as readonly string[]).includes(ctx.membership.role)) {
    return (
      <main className={styles.main}>
        <h1 className={styles.pageTitle}>Analytics</h1>
        <p>Sezione riservata ai ruoli owner, amministratore e manager.</p>
      </main>
    );
  }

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

  // Modalità intervallo (AN6): se from+to validi, aggrega su tutte le serate del
  // periodo invece della singola serata.
  const rangeMode = Boolean(from && to);
  const range = rangeMode ? await getRangeAnalytics(tenant.id, from!, to!) : null;

  const selectedEvent = sorted.find((e) => e.id === serata) ?? sorted[0] ?? null;
  const isOpen = selectedEvent?.status === "open";
  const isClosed = selectedEvent?.status === "closed";

  // Riconciliazione: solo owner/manager, solo su serata chiusa con ordini appesi.
  const canReconcile = (SERATA_OPERATIONAL_ROLES as readonly string[]).includes(ctx.membership.role);
  const reconcilableOrders =
    !rangeMode && selectedEvent && isClosed && canReconcile
      ? await listReconcilableOrdersForClosedEvent(tenant.id, selectedEvent.id)
      : [];

  const savedViews = listSavedViews(tenant.id, session.uid);

  const comparison = await compareClosedEvents(tenant.id, 10);

  // Aggregati per-serata solo quando NON sono in modalità intervallo.
  const [analytics, live, prPerformance, tablePerformance, ordersStats, consumption] =
    rangeMode || !selectedEvent
      ? [null, null, [], null, null, null]
      : await Promise.all([
          getEventAnalytics(tenant.id, selectedEvent.id),
          isOpen ? getEventLiveSnapshot(tenant.id, selectedEvent.id) : Promise.resolve(null),
          getEventPrPerformance(tenant.id, selectedEvent.id),
          getEventTablePerformance(tenant.id, selectedEvent.id),
          getEventOrdersStats(tenant.id, selectedEvent.id),
          getEventConsumptionStats(tenant.id, selectedEvent.id),
        ]);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Analytics</h1>
      <p className={styles.pageDesc}>
        Numeri della serata: prenotazioni, ordini, incasso, prodotti, PR, tavoli e consumi.
      </p>
      <AnalyticsClient
        clubSlug={clubSlug}
        events={eventOptions}
        selectedEventId={selectedEvent?.id ?? null}
        analytics={analytics}
        live={live}
        prPerformance={prPerformance}
        tablePerformance={tablePerformance}
        ordersStats={ordersStats}
        consumption={consumption}
        comparison={comparison}
        reconcilableOrders={reconcilableOrders}
        savedViews={savedViews}
        range={range}
        rangeFrom={from ?? ""}
        rangeTo={to ?? ""}
      />
    </main>
  );
}
