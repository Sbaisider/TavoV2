import Link from "next/link";

type Props = {
  kind: "module-not-active" | "suspended";
  clubName: string;
};

/**
 * Pagine di blocco del layout club (TS-1.1, G-02/G-03): "modulo non incluso
 * nel piano" e "account sospeso". Solo cortesia UI: il controllo vincolante è
 * requireModule lato server (layout e, da TS-1.2, tutte le API).
 */
export function ModuleGatePage({ kind, clubName }: Props) {
  const suspended = kind === "suspended";
  return (
    <main
      style={{
        minHeight: "60vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "var(--space-4, 16px)",
        padding: "var(--space-6, 32px)",
        textAlign: "center",
      }}
    >
      <h1 style={{ fontSize: "1.5rem", fontWeight: 700 }}>
        {suspended ? "Account sospeso" : "Modulo non incluso nel piano"}
      </h1>
      <p style={{ maxWidth: 480, opacity: 0.8 }}>
        {suspended
          ? `L'account di ${clubName} è sospeso: le funzioni del locale non sono disponibili. Contatta l'assistenza Tavò per riattivarlo.`
          : `Il piano attuale di ${clubName} non include il modulo Club. Contatta l'assistenza Tavò per attivarlo.`}
      </p>
      <Link href="/app" className="nav-link">
        ← Torna all'area personale
      </Link>
    </main>
  );
}
