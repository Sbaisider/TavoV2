import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";

type Props = { params: Promise<{ clubSlug: string }> };

/**
 * Guida in una pagina: «come si usa Tavò per una serata» (promessa a chiusura
 * TS-1, consegnata col feedback pilota del 02/10/2026). Linguaggio piano,
 * ogni passo linka la pagina giusta.
 */
export default async function GuidaPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const base = `/app/club/${clubSlug}`;

  const sections: Array<{
    title: string;
    steps: Array<{ text: string; href: string; label: string }>;
  }> = [
    {
      title: "Una volta sola (il primo giorno)",
      steps: [
        {
          text: "Crea la sede del locale e le zone bar (Bar Main, Bar Musa, Cambusa…).",
          href: `${base}/sedi`,
          label: "Sedi",
        },
        {
          text: "Carica la prima bolla con l'OCR: foto o PDF, lui riconosce prodotti, quantità e categorie. Il catalogo si costruisce da solo.",
          href: `${base}/magazzino/stock`,
          label: "Magazzino → Bolle e carichi",
        },
        {
          text: "Imposta gli standard di ogni bar (quante bottiglie deve avere a inizio serata). Dopo qualche serata te li suggerisce l'AI.",
          href: `${base}/magazzino/zone`,
          label: "Magazzino → Zone",
        },
        {
          text: "Fai disegnare la piantina della sala e ricevila già pronta con i tavoli collegati.",
          href: `${base}/piantine`,
          label: "Piantine",
        },
      ],
    },
    {
      title: "Prima della serata",
      steps: [
        {
          text: "Crea la serata (data, format, sede) e aprila quando si parte.",
          href: `${base}/serate`,
          label: "Serate",
        },
        {
          text: "Genera le distinte di prelievo: «porta 4 Grey Goose al Bar Musa». Il magazziniere spunta e le giacenze si muovono da sole.",
          href: `${base}/magazzino/distinte`,
          label: "Magazzino → Distinte",
        },
        {
          text: "Le liste PR si riempiono da sole con i link d'invito; tu approvi le richieste.",
          href: `${base}/liste`,
          label: "Liste",
        },
      ],
    },
    {
      title: "Durante la serata",
      steps: [
        {
          text: "La mappa live della serata: tavoli occupati, ospiti, stato in tempo reale.",
          href: `${base}/serate`,
          label: "Serate → la serata aperta",
        },
        {
          text: "Check-in all'ingresso e ordini ai tavoli dalla stessa serata.",
          href: `${base}/cambusa/ordini-serata`,
          label: "Ordini serata",
        },
      ],
    },
    {
      title: "Dopo la serata (15 minuti)",
      steps: [
        {
          text: "Chiudi la serata da Serate.",
          href: `${base}/serate`,
          label: "Serate",
        },
        {
          text: "Conta rapida: scegli la zona, scrivi solo i numeri che conti, conferma le differenze. Anche dal telefono.",
          href: `${base}/magazzino/inventario`,
          label: "Magazzino → Inventario",
        },
        {
          text: "Rigenera le distinte per riportare i bar a standard prima della prossima serata.",
          href: `${base}/magazzino/distinte`,
          label: "Magazzino → Distinte",
        },
        {
          text: "Guarda l'ordine fornitori già pronto dai consumi: copia il messaggio o scarica il PDF e invialo.",
          href: `${base}/magazzino/ordini-fornitori`,
          label: "Magazzino → Ordini fornitori",
        },
      ],
    },
  ];

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Come si usa Tavò</h1>
      <p className={styles.pageDesc}>
        La serata tipo, in una pagina. Tu non configuri niente: carichi le bolle, conti a fine
        serata e confermi quello che Tavò ti propone.
      </p>

      {sections.map((section) => (
        <section key={section.title}>
          <h2 className={styles.dashSectionTitle}>{section.title}</h2>
          <ol className={styles.guidaList}>
            {section.steps.map((step) => (
              <li key={step.href + step.text} className={styles.guidaStep}>
                <span>{step.text}</span>{" "}
                <Link href={step.href} className={styles.guidaStepLink}>
                  {step.label} →
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}

      <p className={styles.pageDesc}>
        Per l&apos;OCR delle bolle e i suggerimenti AI serve il consenso (una volta sola):{" "}
        <Link href={`${base}/impostazioni/ai`} className={styles.guidaStepLink}>
          Impostazioni → AI →
        </Link>
      </p>
    </main>
  );
}
