import Link from "next/link";
import styles from "../app.module.css";

/**
 * Personal workspace landing page.
 * Accessible to all authenticated users; does not require a personal tenant.
 */
export default function PersonalWorkspacePage() {
  return (
    <main className={styles.page}>
      <section className="section">
        <div className="container">
          <Link
            href="/app"
            className="nav-link small"
            style={{ display: "inline-block", marginBottom: "var(--space-6)" }}
          >
            ← Torna all&apos;hub
          </Link>
          <div className={styles.heroCenter} style={{ textAlign: "left", maxWidth: "36rem" }}>
            <h1 className="h1">Spazio personale</h1>
            <p className="lead" style={{ marginTop: "var(--space-4)", color: "var(--muted)" }}>
              Il tuo spazio Tavò: account, richieste di affiliazione, notifiche e accesso ai locali a cui appartieni.
            </p>
            <div className="card panel" style={{ marginTop: "var(--space-8)" }}>
              <h2 className="h2" style={{ fontSize: "clamp(18px, 2vw, 22px)" }}>
                Da qui puoi
              </h2>
              <ul className="small" style={{ marginTop: "var(--space-3)", paddingLeft: "var(--space-6)", color: "var(--muted)" }}>
                <li>Richiedere l&apos;affiliazione del tuo locale</li>
                <li>Consultare le notifiche</li>
                <li>Accedere ai locali di cui fai parte</li>
                <li>Gestire il tuo account</li>
              </ul>
              <Link href="/app" className="btn" style={{ marginTop: "var(--space-4)", display: "inline-flex" }}>
                Vai all&apos;hub
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
