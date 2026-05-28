import Link from "next/link";
import styles from "../legal.module.css";

export const metadata = {
  title: "Termini di servizio — Tavò",
  description: "Termini di servizio della piattaforma Tavò.",
};

const SECTIONS: { id: string; label: string }[] = [
  { id: "introduzione", label: "Introduzione" },
  { id: "definizioni", label: "Definizioni" },
  { id: "account", label: "Registrazione e account" },
  { id: "accettabile", label: "Uso accettabile" },
  { id: "ruoli", label: "Ruoli e responsabilità" },
  { id: "contenuti", label: "Contenuti dell'utente" },
  { id: "abbonamenti", label: "Abbonamenti e pagamenti" },
  { id: "privacy", label: "Privacy e dati" },
  { id: "responsabilita", label: "Limitazione di responsabilità" },
  { id: "modifiche", label: "Modifiche e cessazione" },
  { id: "legge", label: "Legge applicabile" },
  { id: "contatti", label: "Contatti" },
];

export default function TerminiPage() {
  return (
    <>
      <header>
        <p className={styles.legalEyebrow}>Termini di servizio</p>
        <h1 className={styles.legalTitle}>Termini di servizio</h1>
        <p className={styles.legalLead}>
          Questi termini regolano l&apos;utilizzo di Tavò, la piattaforma operativa per la gestione di
          locali, eventi, tavoli e liste PR.
        </p>
        <p className={styles.legalUpdated}>
          <strong>Ultimo aggiornamento:</strong> 8 maggio 2026 · <strong>In vigore dal:</strong> giorno della pubblicazione su tavoclub.it
        </p>
      </header>

      <p className={styles.legalDisclaimer}>
        <strong>Bozza di lavoro.</strong> Questa pagina è uno scaffold redatto in modo coerente con la prassi B2B SaaS in
        Italia. Prima della pubblicazione in produzione i contenuti devono essere revisionati da un legale
        e adattati al perimetro effettivo del servizio.
      </p>

      <nav className={styles.legalToc} aria-label="Indice della pagina">
        <p className={styles.legalTocTitle}>Sommario</p>
        <ol className={styles.legalTocList}>
          {SECTIONS.map((s, i) => (
            <li key={s.id} className={styles.legalTocItem}>
              <a href={`#${s.id}`}>
                <span className={styles.legalTocItemNum}>{String(i + 1).padStart(2, "0")}</span>
                {s.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <section id="introduzione" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>01</span>Introduzione
        </h2>
        <p className={styles.legalP}>
          Tavò è una piattaforma SaaS che fornisce strumenti operativi per la gestione di discoteche e
          locali notturni: anagrafica del locale, sedi e piantine, eventi, prenotazioni tavoli, liste PR,
          ordini di sala, magazzino e analitiche. Tavò è erogato tramite il sito{" "}
          <a href="https://tavoclub.it" target="_blank" rel="noopener noreferrer">tavoclub.it</a> e relative
          applicazioni mobile e desktop.
        </p>
        <p className={styles.legalP}>
          Utilizzando il servizio, l&apos;utente accetta integralmente i presenti Termini. Se non sei
          d&apos;accordo, non utilizzare il servizio.
        </p>
      </section>

      <section id="definizioni" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>02</span>Definizioni
        </h2>
        <dl className={styles.legalKvList}>
          <dt>Tavò / noi</dt>
          <dd>Il fornitore del servizio (società in costituzione; ragione sociale e P.IVA pubblicate al lancio commerciale).</dd>
          <dt>Utente / tu</dt>
          <dd>La persona fisica che si registra e utilizza il servizio.</dd>
          <dt>Locale / Tenant</dt>
          <dd>L&apos;organizzazione (discoteca, club) collegata a Tavò tramite affiliazione approvata.</dd>
          <dt>Customer Area</dt>
          <dd>Lo spazio personale dell&apos;utente non collegato a un locale.</dd>
          <dt>Membri del team</dt>
          <dd>Gli utenti collegati a un locale con un ruolo (Owner, Admin, Manager, Staff, PR, Ordini, Cassa).</dd>
          <dt>Servizio</dt>
          <dd>L&apos;insieme delle funzionalità rese disponibili da Tavò all&apos;utente e ai locali.</dd>
        </dl>
      </section>

      <section id="account" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>03</span>Registrazione e account
        </h2>
        <p className={styles.legalP}>
          Per usare le funzionalità riservate è necessario creare un account. La registrazione richiede
          un indirizzo email valido, una password sicura (almeno 8 caratteri) o l&apos;accesso tramite un
          provider OAuth supportato (Google, Apple, Microsoft).
        </p>
        <ul className={styles.legalUl}>
          <li>Devi avere almeno 18 anni per registrarti.</li>
          <li>Sei responsabile della riservatezza delle tue credenziali e di ogni attività eseguita
              tramite il tuo account.</li>
          <li>Dichiari che le informazioni fornite sono veritiere e che le manterrai aggiornate.</li>
          <li>Tavò può sospendere o disabilitare l&apos;account in caso di violazione dei presenti Termini
              o uso fraudolento.</li>
        </ul>
        <h3 className={styles.legalH3}>Sicurezza dell&apos;account</h3>
        <p className={styles.legalP}>
          Consigliamo di abilitare l&apos;autenticazione a due fattori (2FA TOTP) dal pannello{" "}
          <Link href="/app/account/sicurezza">Account → Sicurezza</Link>. La password può essere
          ripristinata tramite il flusso{" "}
          <Link href="/password/dimenticata">Password dimenticata</Link>.
        </p>
      </section>

      <section id="accettabile" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>04</span>Uso accettabile
        </h2>
        <p className={styles.legalP}>È vietato usare Tavò per:</p>
        <ul className={styles.legalUl}>
          <li>attività illecite, fraudolente o lesive di diritti altrui;</li>
          <li>caricare contenuti che violino diritti di proprietà intellettuale, privacy o dignità di
              terzi;</li>
          <li>tentare di compromettere la sicurezza, l&apos;integrità o le prestazioni del servizio
              (scraping massivo, reverse engineering, attacchi DoS, bypass dei limiti tecnici);</li>
          <li>impersonare altri utenti o eludere i sistemi di moderazione;</li>
          <li>utilizzare l&apos;infrastruttura per inviare spam o comunicazioni commerciali non
              richieste a terzi.</li>
        </ul>
      </section>

      <section id="ruoli" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>05</span>Ruoli e responsabilità del locale
        </h2>
        <p className={styles.legalP}>
          Il locale che si affilia a Tavò assume la titolarità dei dati operativi (eventi, prenotazioni,
          ordini, anagrafica clienti, scorte). I membri del team del locale agiscono per conto del locale
          stesso e sono soggetti alle politiche definite dall&apos;Owner del Tenant.
        </p>
        <ul className={styles.legalUl}>
          <li><span className={styles.legalEm}>Owner / Admin</span>: gestione completa del locale, configurazione, billing.</li>
          <li><span className={styles.legalEm}>Manager</span>: operatività quotidiana, eventi, tavoli, ruoli operativi.</li>
          <li><span className={styles.legalEm}>Staff / Ordini / Cassa</span>: operatività di sala/bar, scorte, ordini.</li>
          <li><span className={styles.legalEm}>PR</span>: gestione liste PR ed entrate dei propri ospiti.</li>
        </ul>
        <p className={styles.legalP}>
          Il locale è responsabile di assicurare che ogni membro del team operi in conformità alla
          normativa applicabile (lavoro, fisco, sicurezza alimentare, somministrazione di alcolici,
          GDPR sui dati dei clienti).
        </p>
      </section>

      <section id="contenuti" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>06</span>Contenuti dell&apos;utente
        </h2>
        <p className={styles.legalP}>
          Mantieni la titolarità di tutti i contenuti che carichi su Tavò (foto profilo, dati locale,
          listini, anagrafiche). Concedi a Tavò una licenza non esclusiva, mondiale e revocabile,
          limitata al solo scopo di erogare il servizio (storage, backup, mostrare i tuoi contenuti
          a te e ai membri autorizzati del tuo locale).
        </p>
        <p className={styles.legalP}>
          Tavò non rivendica diritti di proprietà sui tuoi contenuti e non li userà per addestrare
          modelli di intelligenza artificiale di terze parti senza il tuo consenso esplicito.
        </p>
      </section>

      <section id="abbonamenti" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>07</span>Abbonamenti e pagamenti
        </h2>
        <p className={styles.legalP}>
          La <Link href="/prezzi">pagina prezzi</Link> riporta i piani attivi. Gli abbonamenti si
          rinnovano automaticamente alla scadenza, salvo disdetta dal pannello del locale prima del
          rinnovo. Il pagamento è elaborato tramite provider terzi (Stripe o equivalenti) — Tavò non
          conserva i dati della carta.
        </p>
        <p className={styles.legalP}>
          In caso di mancato pagamento Tavò può sospendere l&apos;accesso operativo, mantenendo i dati
          disponibili in sola lettura per un periodo di grazia (standard: 30 giorni) prima
          dell&apos;archiviazione.
        </p>
      </section>

      <section id="privacy" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>08</span>Privacy e dati personali
        </h2>
        <p className={styles.legalP}>
          Il trattamento dei dati personali è regolato dalla nostra{" "}
          <Link href="/privacy">Privacy Policy</Link>. In sintesi: Tavò raccoglie i dati strettamente
          necessari a erogare il servizio, li conserva con misure di sicurezza adeguate (cifratura at
          rest dei segreti, JWT cookie httpOnly, hash bcrypt delle password) e non li vende a terzi.
        </p>
      </section>

      <section id="responsabilita" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>09</span>Limitazione di responsabilità
        </h2>
        <p className={styles.legalP}>
          Tavò è erogato &laquo;as is&raquo;. Mettiamo il massimo impegno nel garantire continuità,
          backup e sicurezza, ma non possiamo escludere disservizi imprevedibili. Nei limiti consentiti
          dalla legge, Tavò non risponde di danni indiretti, mancato guadagno o perdita di dati derivati
          dall&apos;uso del servizio.
        </p>
        <p className={styles.legalP}>
          La responsabilità complessiva di Tavò verso un locale è in ogni caso limitata
          all&apos;importo pagato per il servizio nei 12 mesi precedenti l&apos;evento dannoso.
        </p>
      </section>

      <section id="modifiche" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>10</span>Modifiche e cessazione
        </h2>
        <p className={styles.legalP}>
          Tavò può modificare questi Termini per esigenze di servizio, sicurezza o conformità
          normativa. Le modifiche significative saranno comunicate via email e/o tramite avviso in app
          almeno 15 giorni prima dell&apos;entrata in vigore. L&apos;uso del servizio dopo la data di
          efficacia costituisce accettazione delle modifiche.
        </p>
        <p className={styles.legalP}>
          Puoi cessare l&apos;account in qualsiasi momento dal pannello{" "}
          <Link href="/app/account/privacy">Account → Privacy e dati</Link>. La cessazione disabilita
          l&apos;accesso e nasconde i dati personali; le righe storiche (ordini, audit log) restano per
          integrità contabile per il periodo previsto dalla legge.
        </p>
      </section>

      <section id="legge" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>11</span>Legge applicabile e foro
        </h2>
        <p className={styles.legalP}>
          I presenti Termini sono regolati dalla legge italiana. Per ogni controversia è competente in
          via esclusiva il foro di Roma, salvo i diritti inderogabili dei consumatori previsti dalla
          legge.
        </p>
      </section>

      <section id="contatti" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>12</span>Contatti
        </h2>
        <p className={styles.legalP}>
          Per domande sui Termini scrivi a{" "}
          <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>.
        </p>
      </section>

      <footer className={styles.legalFooter}>
        <a href="#" className={styles.legalFooterLink}>↑ Torna su</a>
        <span className={styles.legalFooterMeta}>v0.9 · ultimo aggiornamento 8 maggio 2026</span>
      </footer>
    </>
  );
}
