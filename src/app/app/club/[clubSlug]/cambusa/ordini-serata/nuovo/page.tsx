import Link from "next/link";
import styles from "@/modules/club/ui/club.module.css";
import { clubOrderComposerHref } from "@/lib/orders/order-navigation";

type Props = {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Composer ordine (UI in implementazione). Contesto obbligatorio: `reservationId` (prenotazione serata).
 * `eventId` opzionale ma consigliato (stesso URL usato da Ordini e da Serate).
 */
export default async function ClubOrderComposerPage({ params, searchParams }: Props) {
  const { clubSlug } = await params;
  const sp = await searchParams;
  const reservationId = typeof sp.reservationId === "string" ? sp.reservationId.trim() : "";
  const eventId = typeof sp.eventId === "string" ? sp.eventId.trim() : undefined;
  const orderId = typeof sp.orderId === "string" ? sp.orderId.trim() : undefined;

  const backOrdini = `/app/club/${encodeURIComponent(clubSlug)}/cambusa/ordini-serata`;

  if (!reservationId) {
    return (
      <main className={styles.main}>
        <h1 className={styles.pageTitle}>Nuovo ordine</h1>
        <p className={styles.pageDesc}>
          Un ordine deve essere creato nel contesto di una <strong>prenotazione esistente</strong> della serata. Non è
          prevista la creazione su tavolo generico senza prenotazione.
        </p>
        <p className={styles.pageDesc}>
          Da <strong>Ordini</strong> scegli la prenotazione in Ordini serata; da <strong>Serate</strong> usa «Crea
          ordine» sulla prenotazione nell&apos;elenco.
        </p>
        <nav style={{ marginTop: "var(--space-6)", display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
          <Link href={backOrdini} className={styles.orderCtaButton}>
            Ordini serata — scegli prenotazione
          </Link>
          <Link href={`/app/club/${encodeURIComponent(clubSlug)}/serate`} className={styles.navLink}>
            Serate
          </Link>
        </nav>
      </main>
    );
  }

  const canonical = clubOrderComposerHref(clubSlug, { reservationId, eventId, orderId });

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Nuovo ordine</h1>
      <p className={styles.pageDesc}>
        Composizione ordine (in implementazione). Contesto: prenotazione <code>{reservationId}</code>
        {eventId ? (
          <>
            {" "}
            · serata <code>{eventId}</code>
          </>
        ) : null}
        {orderId ? (
          <>
            {" "}
            · ordine <code>{orderId}</code>
          </>
        ) : null}
        . Tavolo e ospite derivano dalla prenotazione; stesso dominio ordini se arrivi da Ordini o da Serate. Alla
        creazione della bozza il sistema registra <strong>origine UI</strong> (contesto Ordini/Serate) e{" "}
        <strong>creatore</strong> (utente autenticato), separatamente e senza input manuale.
      </p>
      <nav style={{ marginTop: "var(--space-6)", display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
        <Link href={backOrdini} className={styles.navLink}>
          ← Ordini serata
        </Link>
        <Link href={`/app/club/${encodeURIComponent(clubSlug)}/serate`} className={styles.navLink}>
          Serate
        </Link>
        <span className={styles.pageDesc} style={{ alignSelf: "center", fontSize: "12px" }}>
          URL: <code>{canonical}</code>
        </span>
      </nav>
    </main>
  );
}
