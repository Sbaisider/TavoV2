import Link from "next/link";
import styles from "../legal.module.css";

export const metadata = {
  title: "Privacy Policy — Tavò",
  description: "Informativa sul trattamento dei dati personali di Tavò.",
};

const SECTIONS: { id: string; label: string }[] = [
  { id: "titolare", label: "Titolare del trattamento" },
  { id: "dati", label: "Dati raccolti" },
  { id: "finalita", label: "Finalità e basi giuridiche" },
  { id: "conservazione", label: "Conservazione dei dati" },
  { id: "destinatari", label: "Destinatari e fornitori" },
  { id: "trasferimenti", label: "Trasferimenti extra-UE" },
  { id: "diritti", label: "I tuoi diritti" },
  { id: "cookie", label: "Cookie e tecnologie simili" },
  { id: "marketing", label: "Comunicazioni marketing" },
  { id: "sicurezza", label: "Sicurezza" },
  { id: "minori", label: "Minori" },
  { id: "modifiche", label: "Modifiche all'informativa" },
  { id: "contatti", label: "Contatti" },
];

export default function PrivacyPage() {
  return (
    <>
      <header>
        <p className={styles.legalEyebrow}>Privacy Policy</p>
        <h1 className={styles.legalTitle}>Privacy Policy</h1>
        <p className={styles.legalLead}>
          Informativa sul trattamento dei dati personali ai sensi del Reg. UE 2016/679 (GDPR)
          e del D.lgs. 196/2003 come novellato.
        </p>
        <p className={styles.legalUpdated}>
          <strong>Ultimo aggiornamento:</strong> 8 maggio 2026 · <strong>In vigore dal:</strong> giorno della pubblicazione su tavoclub.it
        </p>
      </header>

      <p className={styles.legalDisclaimer}>
        <strong>Bozza di lavoro.</strong> Questa pagina è uno scaffold redatto in coerenza con il GDPR e la
        prassi italiana per servizi SaaS B2B. Prima della pubblicazione in produzione i contenuti
        devono essere revisionati da un legale o DPO e adattati al perimetro effettivo dei
        trattamenti, dei fornitori usati (subprocessor) e delle scelte tecniche definitive.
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

      <section id="titolare" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>01</span>Titolare del trattamento
        </h2>
        <p className={styles.legalP}>
          Il Titolare del trattamento dei dati personali è{" "}
          <span className={styles.legalEm}>Tavò</span> (società in costituzione; ragione sociale,
          P.IVA e sede saranno pubblicate al lancio commerciale). Per ogni richiesta puoi
          scrivere a{" "}
          <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>.
        </p>
        <p className={styles.legalP}>
          Nel rapporto con i locali affiliati, Tavò opera come{" "}
          <span className={styles.legalEm}>responsabile del trattamento</span> per i dati che il
          locale tratta a nome proprio (anagrafiche clienti finali, prenotazioni, liste PR). I
          locali sono titolari autonomi del trattamento di quei dati.
        </p>
      </section>

      <section id="dati" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>02</span>Dati raccolti
        </h2>
        <h3 className={styles.legalH3}>Dati forniti direttamente</h3>
        <ul className={styles.legalUl}>
          <li>Dati di registrazione: nome, email, password (in forma di hash bcrypt), telefono se inserito.</li>
          <li>Dati profilo: avatar (iniziali generate dal nome), preferenze interfaccia.</li>
          <li>Dati di affiliazione del locale: ragione sociale, indirizzo, sedi, configurazione operativa.</li>
          <li>Contenuti caricati: anagrafica clienti, prenotazioni, liste PR, ordini, scorte di magazzino.</li>
        </ul>
        <h3 className={styles.legalH3}>Dati raccolti automaticamente</h3>
        <ul className={styles.legalUl}>
          <li>Dati tecnici: indirizzo IP, user agent, timestamp di accesso, log di sicurezza
              (tentativi di login falliti, lockout, audit log delle azioni sensibili).</li>
          <li>Cookie tecnici: cookie di sessione (<span className={styles.legalCode}>tavo_session</span>,
              JWT httpOnly) e preferenze interfaccia (<span className={styles.legalCode}>tavo-density</span>).</li>
        </ul>
        <h3 className={styles.legalH3}>Dati ricevuti da terze parti (OAuth)</h3>
        <p className={styles.legalP}>
          Quando accedi tramite Google, Apple o Microsoft, riceviamo dal provider: identificativo
          stabile (sub), email, stato di verifica dell&apos;email e nome (se autorizzato). Non
          riceviamo né conserviamo password del provider.
        </p>
      </section>

      <section id="finalita" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>03</span>Finalità e basi giuridiche
        </h2>
        <dl className={styles.legalKvList}>
          <dt>Erogazione del servizio</dt>
          <dd>Esecuzione del contratto (art. 6.1.b GDPR). Senza questi dati non possiamo fornire il servizio.</dd>
          <dt>Sicurezza dell&apos;account</dt>
          <dd>Legittimo interesse (art. 6.1.f) e obblighi di legge (art. 6.1.c) per prevenzione frodi e log di audit.</dd>
          <dt>Comunicazioni di servizio</dt>
          <dd>Esecuzione del contratto: invio email transazionali (verifica email, password reset, conferme operative).</dd>
          <dt>Comunicazioni marketing</dt>
          <dd>Consenso esplicito (art. 6.1.a). Solo se hai espressamente acconsentito al momento della registrazione o successivamente.</dd>
          <dt>Adempimenti fiscali / contabili</dt>
          <dd>Obbligo di legge (art. 6.1.c) per la conservazione dei dati di fatturazione (10 anni).</dd>
          <dt>Difesa legale</dt>
          <dd>Legittimo interesse (art. 6.1.f) in caso di controversie.</dd>
        </dl>
      </section>

      <section id="conservazione" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>04</span>Conservazione dei dati
        </h2>
        <ul className={styles.legalUl}>
          <li><span className={styles.legalEm}>Account attivi</span>: per tutta la durata del rapporto.</li>
          <li><span className={styles.legalEm}>Account chiusi</span>: 30 giorni di periodo di grazia (sola lettura), poi i dati personali sono pseudonimizzati. Le righe storiche operative (ordini, audit) restano per integrità contabile.</li>
          <li><span className={styles.legalEm}>Log tecnici e di sicurezza</span>: massimo 90 giorni in produzione.</li>
          <li><span className={styles.legalEm}>Dati di fatturazione</span>: 10 anni come da normativa fiscale.</li>
          <li><span className={styles.legalEm}>Email transazionali inviate</span>: log di consegna 30 giorni.</li>
        </ul>
      </section>

      <section id="destinatari" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>05</span>Destinatari e fornitori
        </h2>
        <p className={styles.legalP}>
          I dati sono accessibili al personale autorizzato di Tavò e ai membri del team del tuo
          locale (per le sole funzioni del loro ruolo). Per erogare il servizio ci avvaliamo di
          fornitori esterni (responsabili del trattamento ex art. 28 GDPR):
        </p>
        <ul className={styles.legalUl}>
          <li>Hosting e database: provider cloud nell&apos;UE (l&apos;elenco completo dei subprocessor è disponibile su richiesta).</li>
          <li>Email transazionali: fornitore SMTP scelto al lancio (es. Resend, Postmark, Brevo).</li>
          <li>Pagamenti: provider PCI-DSS conforme (es. Stripe). Tavò non conserva dati di carta.</li>
          <li>Provider OAuth opzionali: Google, Apple, Microsoft (solo se l&apos;utente sceglie di usarli).</li>
          <li>
            Funzioni di intelligenza artificiale (es. lettura automatica delle bolle di
            consegna): Anthropic PBC (USA), attivo solo con il consenso esplicito del
            titolare del locale nelle Impostazioni AI. I documenti inviati possono
            contenere dati del fornitore (P.IVA, IBAN, recapiti); i dati non vengono
            usati per l&apos;addestramento dei modelli e non vengono conservati in chiaro
            nei nostri log (solo impronta crittografica, costi ed esiti).
          </li>
          <li>Strumenti di analytics privacy-friendly (cookieless), solo dopo consenso ove richiesto.</li>
        </ul>
        <p className={styles.legalP}>
          I dati non sono venduti né ceduti per finalità commerciali a terzi.
        </p>
      </section>

      <section id="trasferimenti" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>06</span>Trasferimenti extra-UE
        </h2>
        <p className={styles.legalP}>
          Quando un fornitore opera al di fuori dell&apos;UE/SEE (es. provider OAuth americani
          o il provider AI Anthropic per le funzioni di intelligenza artificiale),
          il trasferimento avviene con garanzie adeguate ai sensi degli artt. 44-49 GDPR
          (Standard Contractual Clauses, Data Privacy Framework UE-USA) e, per le funzioni
          AI, solo previo consenso esplicito del titolare del locale.
        </p>
      </section>

      <section id="diritti" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>07</span>I tuoi diritti
        </h2>
        <p className={styles.legalP}>In ogni momento puoi esercitare i diritti previsti dagli artt. 15-22 GDPR:</p>
        <ul className={styles.legalUl}>
          <li><span className={styles.legalEm}>Accesso</span>: ottenere conferma dei dati trattati e una copia.</li>
          <li><span className={styles.legalEm}>Rettifica</span>: aggiornare dati inesatti dal pannello{" "}
              <Link href="/app/account">Account</Link>.</li>
          <li><span className={styles.legalEm}>Cancellazione</span>: chiudere l&apos;account dal pannello{" "}
              <Link href="/app/account/privacy">Account → Privacy e dati</Link>.</li>
          <li><span className={styles.legalEm}>Portabilità</span>: esportare i tuoi dati in formato JSON dal medesimo pannello.</li>
          <li><span className={styles.legalEm}>Opposizione e limitazione</span>: scrivendo a{" "}
              <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>.</li>
          <li><span className={styles.legalEm}>Revoca del consenso</span>: in qualsiasi momento per le finalità basate sul consenso (es. marketing).</li>
          <li><span className={styles.legalEm}>Reclamo all&apos;Autorità Garante</span>: <a href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer">garanteprivacy.it</a>.</li>
        </ul>
        <p className={styles.legalP}>
          Le richieste di esercizio dei diritti sono evase senza ingiustificato ritardo e comunque
          entro 30 giorni dalla ricezione.
        </p>
      </section>

      <section id="cookie" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>08</span>Cookie e tecnologie simili
        </h2>
        <p className={styles.legalP}>Tavò usa esclusivamente:</p>
        <ul className={styles.legalUl}>
          <li><span className={styles.legalCode}>tavo_session</span>: cookie tecnico di sessione (JWT, httpOnly, sameSite=lax, secure in prod, scadenza 7-30 gg).</li>
          <li><span className={styles.legalCode}>tavo-density</span>: preferenza interfaccia salvata in localStorage (non viene inviata al server).</li>
          <li><span className={styles.legalCode}>tavo-notifications-prefs</span>: preferenze notifiche locali in localStorage.</li>
        </ul>
        <p className={styles.legalP}>
          I cookie tecnici non richiedono consenso preventivo. Non utilizziamo cookie di profilazione
          o di terze parti per advertising.
        </p>
      </section>

      <section id="marketing" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>09</span>Comunicazioni marketing
        </h2>
        <p className={styles.legalP}>
          Le comunicazioni di marketing (newsletter, offerte, novità prodotto) sono inviate solo se hai
          espressamente acconsentito al momento della registrazione o successivamente.
        </p>
        <p className={styles.legalP}>
          Puoi revocare il consenso in qualsiasi momento dal pannello{" "}
          <Link href="/app/account/notifiche">Account → Notifiche</Link> o cliccando il link di
          disiscrizione presente in ogni email marketing.
        </p>
      </section>

      <section id="sicurezza" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>10</span>Sicurezza
        </h2>
        <p className={styles.legalP}>
          Tavò adotta misure tecniche e organizzative adeguate per proteggere i dati personali:
        </p>
        <ul className={styles.legalUl}>
          <li>Password salvate solo come hash bcrypt (non reversibile).</li>
          <li>Sessione JWT firmata HS256 con cookie httpOnly, sameSite=lax e secure in produzione.</li>
          <li>Cifratura at-rest dei segreti sensibili (TOTP secret) tramite AES-256-GCM.</li>
          <li>Account lockout dopo 5 tentativi di accesso falliti consecutivi.</li>
          <li>Autenticazione a due fattori TOTP opzionale ma incoraggiata.</li>
          <li>Audit log delle azioni sensibili.</li>
          <li>Backup giornalieri del database con retention configurabile.</li>
          <li>Connessioni in HTTPS in produzione, HSTS attivo.</li>
        </ul>
        <p className={styles.legalP}>
          In caso di violazione dei dati personali, Tavò notifica l&apos;Autorità Garante entro 72 ore
          dalla scoperta e gli utenti interessati senza ingiustificato ritardo, come previsto dagli
          artt. 33-34 GDPR.
        </p>
      </section>

      <section id="minori" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>11</span>Minori
        </h2>
        <p className={styles.legalP}>
          Il servizio è rivolto a maggiorenni. Non raccogliamo consapevolmente dati di minori di 18
          anni. Se vieni a conoscenza che un minore ha creato un account, scrivi a{" "}
          <a href="mailto:info@tavoclub.it">info@tavoclub.it</a> per la cancellazione.
        </p>
      </section>

      <section id="modifiche" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>12</span>Modifiche all&apos;informativa
        </h2>
        <p className={styles.legalP}>
          Tavò può aggiornare questa informativa in caso di nuove funzionalità, nuovi fornitori o
          aggiornamenti normativi. Le modifiche significative sono comunicate via email e/o tramite
          avviso in app. La data di ultimo aggiornamento è sempre indicata in alto.
        </p>
      </section>

      <section id="contatti" className={styles.legalSection}>
        <h2 className={styles.legalH2}>
          <span className={styles.legalH2Num}>13</span>Contatti
        </h2>
        <p className={styles.legalP}>
          Per ogni richiesta legata al trattamento dei dati personali:
          <br />
          <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>
        </p>
        <p className={styles.legalP}>
          Per richieste di natura generale:{" "}
          <a href="mailto:info@tavoclub.it">info@tavoclub.it</a>
        </p>
      </section>

      <footer className={styles.legalFooter}>
        <a href="#" className={styles.legalFooterLink}>↑ Torna su</a>
        <span className={styles.legalFooterMeta}>v0.9 · ultimo aggiornamento 8 maggio 2026</span>
      </footer>
    </>
  );
}
