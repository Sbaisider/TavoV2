"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "../account/account.module.css";

type AffiliationStatus = "PENDING" | "APPROVED" | "REJECTED" | null;

type StatusInfo = {
  status: AffiliationStatus;
  clubName?: string | null;
  noteFromAdmin?: string | null;
  createdAt?: string | null;
};

export default function AffiliazionePage() {
  const [info, setInfo] = useState<StatusInfo>({ status: null });
  const [statusLoading, setStatusLoading] = useState(true);

  // Form fields
  const [clubName, setClubName] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [instagram, setInstagram] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [noteFromUser, setNoteFromUser] = useState("");

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carica lo stato della richiesta corrente
  useEffect(() => {
    let cancelled = false;
    function load() {
      fetch("/api/me/affiliation-status", { credentials: "include", cache: "no-store" })
        .then((res) => res.json())
        .then((json) => {
          if (cancelled || !json.ok) return;
          const req = json.data?.request;
          setInfo({
            status: req?.status ?? null,
            clubName: req?.clubName ?? null,
            noteFromAdmin: req?.noteFromAdmin ?? null,
            createdAt: req?.createdAt ?? null,
          });
        })
        .finally(() => {
          if (!cancelled) setStatusLoading(false);
        });
    }
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [success]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!clubName.trim()) {
      setError("Il nome del locale è obbligatorio.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/affiliations/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          clubName: clubName.trim(),
          city: city.trim() || undefined,
          address: address.trim() || undefined,
          instagram: instagram.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
          noteFromUser: noteFromUser.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        const msg =
          json?.error?.message ??
          (typeof json?.error === "string" ? json.error : "Errore nell'invio della richiesta");
        setError(msg);
        return;
      }
      setSuccess(true);
    } catch {
      setError("Errore di connessione");
    } finally {
      setLoading(false);
    }
  }

  /* ============== Loading ============== */
  if (statusLoading) {
    return (
      <main className={styles.accountPage}>
        <div className={styles.accountContainer} style={{ gridTemplateColumns: "1fr" }}>
          <div className={styles.accountContent}>
            <p className={styles.fieldHint}>Caricamento…</p>
          </div>
        </div>
      </main>
    );
  }

  const { status } = info;

  return (
    <main className={styles.accountPage}>
      <div className={styles.accountContainer} style={{ gridTemplateColumns: "1fr", maxWidth: 720 }}>
        <div className={styles.accountContent}>
          <Link href="/app" className={styles.sidebarBackLink} style={{ marginBottom: "var(--space-4)" }}>
            <span aria-hidden>←</span> Torna all&apos;hub
          </Link>

          <header className={styles.contentHeader}>
            <span className={styles.contentEyebrow}>Affiliazione</span>
            <h1 className={styles.contentTitle}>Affilia il tuo locale</h1>
            <p className={styles.contentLead}>
              Compila il modulo per inviarci la richiesta. Il team di Tavò la rivede e ti
              contatta entro pochi giorni. Una volta approvata avrai accesso a serate, tavoli,
              liste PR e cambusa.
            </p>
          </header>

          {/* ============== Stato PENDING ============== */}
          {status === "PENDING" && (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <div>
                  <h2 className={styles.cardTitle}>Richiesta in revisione</h2>
                  <p className={styles.cardDesc}>
                    Abbiamo ricevuto la tua richiesta{info.clubName ? ` per ${info.clubName}` : ""}.
                    Il team di Tavò la sta esaminando — riceverai un&apos;email non appena ci sarà
                    un aggiornamento.
                  </p>
                </div>
                <span className={`${styles.profileBadge} ${styles.profileBadgeWarn}`}>
                  <span className={styles.profileBadgeDot} />
                  In revisione
                </span>
              </div>
              <div className={styles.fieldOkBox}>
                <strong style={{ color: "var(--text)" }}>Cosa succede ora?</strong>
                <ul style={{ margin: "var(--space-2) 0 0 var(--space-5)", padding: 0, fontSize: 13, lineHeight: 1.6 }}>
                  <li>Verifica del locale e dei contatti forniti</li>
                  <li>Possibile contatto del nostro team via email o telefono</li>
                  <li>Approvazione (o richiesta di integrazioni) — di solito entro 3-5 giorni lavorativi</li>
                </ul>
              </div>
              <div className={styles.actionsRow}>
                <Link href="/app" className={styles.btnSecondary}>
                  Torna all&apos;hub
                </Link>
                <Link href="/app/notifiche" className={styles.btnSecondary}>
                  Vedi notifiche
                </Link>
              </div>
            </section>
          )}

          {/* ============== Stato APPROVED ============== */}
          {status === "APPROVED" && (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <div>
                  <h2 className={styles.cardTitle}>Affiliazione approvata 🎉</h2>
                  <p className={styles.cardDesc}>
                    {info.clubName ? `"${info.clubName}"` : "Il tuo locale"} è ora collegato a Tavò.
                    Puoi accedere agli strumenti operativi del locale dall&apos;hub.
                  </p>
                </div>
                <span className={`${styles.profileBadge} ${styles.profileBadgeOk}`}>
                  <span className={styles.profileBadgeDot} />
                  Approvata
                </span>
              </div>
              <div className={styles.actionsRow}>
                <Link href="/app" className={styles.btnPrimary}>
                  Apri il locale
                </Link>
              </div>
            </section>
          )}

          {/* ============== Stato REJECTED → mostra form + banner motivo ============== */}
          {status === "REJECTED" && (
            <div className={styles.fieldErrorBox} style={{ marginBottom: "var(--space-4)" }}>
              <strong>La precedente richiesta non è stata approvata.</strong>
              {info.noteFromAdmin ? (
                <>
                  <br />
                  Note dal team Tavò:{" "}
                  <em style={{ color: "var(--text)" }}>{info.noteFromAdmin}</em>
                </>
              ) : null}
              <br />
              Puoi inviare una nuova richiesta compilando il modulo qui sotto. Controlla le{" "}
              <Link href="/app/notifiche" style={{ color: "var(--accent)", textDecoration: "underline" }}>
                notifiche
              </Link>{" "}
              per eventuali dettagli aggiuntivi.
            </div>
          )}

          {/* ============== Success post-invio ============== */}
          {success && status !== "APPROVED" && status !== "PENDING" && (
            <div className={styles.fieldOkBox}>
              <strong style={{ color: "var(--text)" }}>Richiesta inviata.</strong> Ti aggiorneremo
              non appena il team avrà esaminato la tua affiliazione.
            </div>
          )}

          {/* ============== FORM (visibile se non c'è già una richiesta PENDING/APPROVED) ============== */}
          {(status === null || status === "REJECTED") && !success && (
            <form onSubmit={handleSubmit} className={styles.card} noValidate>
              <div className={styles.cardHead}>
                <div>
                  <h2 className={styles.cardTitle}>Dati del locale</h2>
                  <p className={styles.cardDesc}>
                    Solo il nome è obbligatorio. Gli altri dati ci aiutano a verificarti più
                    rapidamente.
                  </p>
                </div>
              </div>

              <div className={styles.field}>
                <label htmlFor="clubName" className={styles.label}>
                  Nome del locale <span style={{ color: "#f8b4b4" }}>*</span>
                </label>
                <input
                  id="clubName"
                  type="text"
                  value={clubName}
                  onChange={(e) => setClubName(e.target.value)}
                  className={styles.input}
                  autoComplete="organization"
                  required
                  placeholder="Es. Caffè Sirio"
                />
              </div>

              <div className={styles.fieldRow}>
                <div className={styles.field}>
                  <label htmlFor="city" className={styles.label}>
                    Città
                  </label>
                  <input
                    id="city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={styles.input}
                    autoComplete="address-level2"
                    placeholder="Roma"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="address" className={styles.label}>
                    Indirizzo
                  </label>
                  <input
                    id="address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={styles.input}
                    autoComplete="street-address"
                    placeholder="Via Roma 1"
                  />
                </div>
              </div>

              <div className={styles.fieldRow}>
                <div className={styles.field}>
                  <label htmlFor="instagram" className={styles.label}>
                    Instagram
                  </label>
                  <input
                    id="instagram"
                    type="text"
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    className={styles.input}
                    placeholder="@nomedellocale"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="contactPhone" className={styles.label}>
                    Telefono di contatto
                  </label>
                  <input
                    id="contactPhone"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className={styles.input}
                    autoComplete="tel"
                    placeholder="+39 …"
                  />
                </div>
              </div>

              <div className={styles.field}>
                <label htmlFor="noteFromUser" className={styles.label}>
                  Note <span style={{ color: "var(--muted)", fontWeight: 400 }}>(facoltative)</span>
                </label>
                <textarea
                  id="noteFromUser"
                  value={noteFromUser}
                  onChange={(e) => setNoteFromUser(e.target.value)}
                  className={styles.textarea}
                  rows={4}
                  placeholder="Aggiungi info utili: tipologia di serate, capienza, sito web, link rilevanti, ecc."
                />
              </div>

              {error && (
                <div role="alert" className={styles.fieldErrorBox}>
                  {error}
                </div>
              )}

              <div className={styles.actionsRow}>
                <button type="submit" className={styles.btnPrimary} disabled={loading || !clubName.trim()}>
                  {loading ? "Invio in corso…" : "Invia richiesta di affiliazione"}
                </button>
                <Link href="/app" className={styles.btnSecondary}>
                  Annulla
                </Link>
              </div>
            </form>
          )}

          {/* ============== Box informativo: cosa succede dopo ============== */}
          {(status === null || status === "REJECTED") && !success && (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <div>
                  <h2 className={styles.cardTitle}>Come funziona</h2>
                  <p className={styles.cardDesc}>
                    L&apos;affiliazione a Tavò è gratuita in fase di richiesta. La sottoscrizione
                    a un piano si attiva solo dopo l&apos;approvazione e l&apos;onboarding con il
                    nostro team.
                  </p>
                </div>
              </div>
              <ol style={{ margin: 0, paddingLeft: "var(--space-5)", fontSize: 13.5, lineHeight: 1.65, color: "var(--muted)" }}>
                <li><strong style={{ color: "var(--text)" }}>Invii la richiesta</strong> con i dati base del locale.</li>
                <li><strong style={{ color: "var(--text)" }}>Il team Tavò verifica</strong> le informazioni e ti contatta entro 3-5 giorni.</li>
                <li><strong style={{ color: "var(--text)" }}>Onboarding</strong>: insieme configuriamo lo spazio del locale (sedi, piantina opzionale, ruoli del team).</li>
                <li><strong style={{ color: "var(--text)" }}>Attivazione piano</strong>: scegli il piano di abbonamento e accendi gli strumenti operativi.</li>
              </ol>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
