/**
 * Fallback offline della PWA (F9): servita dal service worker quando una
 * navigazione fallisce per mancanza di rete. Statica, zero dipendenze da API.
 */
export const metadata = { title: "Tavò — Offline" };

export default function OfflinePage() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        padding: 24,
        textAlign: "center",
      }}
    >
      <h1 style={{ fontSize: 28, margin: 0 }}>Sei offline</h1>
      <p style={{ color: "var(--muted)", maxWidth: 420, margin: 0 }}>
        Tavò ha bisogno della rete per i dati della serata. Controlla la connessione e riprova:
        questa pagina si aggiorna da sola appena torni online.
      </p>
      <OfflineRetryScript />
    </main>
  );
}

/** Reload automatico quando la connessione torna. Inline, niente client component. */
function OfflineRetryScript() {
  const code = `window.addEventListener('online',function(){location.reload()});`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
