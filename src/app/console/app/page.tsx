export default function ConsoleDashboardPage() {
  return (
    <div className="stack-lg">
      {/* Header pagina */}
      <header className="stack-sm">
        <h1 className="h1">Dashboard</h1>
        <p className="lead" style={{ maxWidth: 720 }}>
          Qui gestisci tutto quello che il cliente non vede: piantina tavoli,
          serate, staff, magazzino, casse e report. È il retro palco della tua
          discoteca.
        </p>
      </header>

      {/* Blocco "locale corrente" + azioni rapide */}
      <section className="card panel" style={{ marginTop: 24 }}>
        <div className="card-body stack-md">
          <div className="stack-xs">
            <p className="label">Locale corrente</p>
            <h2 className="h3" style={{ margin: 0 }}>
              Il tuo locale
            </h2>
            <p className="helper" style={{ margin: 0 }}>
              Città: — • Stato: <span className="badge badge-success">Approved</span>
            </p>
            <p className="helper" style={{ marginTop: 8 }}>
              In futuro qui mostriamo anche: prossima serata, capacità residua,
              staff in turno, alert di magazzino, ecc.
            </p>
          </div>

          <div
            className="actions-row"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              justifyContent: "flex-start",
            }}
          >
            <button className="btn btn-primary">Nuova serata</button>
            <button className="btn pill">Apri piantina</button>
            <button className="btn pill">Controlla scorte</button>
          </div>
        </div>
      </section>

      {/* Moduli Tavò */}
      <section className="stack-md" style={{ marginTop: 40 }}>
        <div className="stack-xs">
          <h2 className="h4">Moduli Tavò</h2>
          <p className="helper" style={{ maxWidth: 720 }}>
            Ogni sezione è un “modulo” con la sua interfaccia dedicata. Da qui li
            apri da web, poi gli stessi moduli li userai anche da app mobile.
          </p>
        </div>

        <div
          className="modules-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 20,
          }}
        >
          {/* Piantina tavoli */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">P</p>
              <h3 className="h5">Piantina tavoli</h3>
              <p className="helper">
                Mappa interattiva, prenotazioni e stato dei tavoli in tempo reale.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>

          {/* Serate & liste */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">S</p>
              <h3 className="h5">Serate &amp; liste</h3>
              <p className="helper">
                Crea serate, gestisci liste, biglietti, ospiti e capienza del
                locale.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>

          {/* Magazzino & cambusa */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">M</p>
              <h3 className="h5">Magazzino &amp; cambusa</h3>
              <p className="helper">
                Scarichi ai bar, movimenti di magazzino, giacenze e riordini.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>

          {/* Cassa & incassi */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">C</p>
              <h3 className="h5">Cassa &amp; incassi</h3>
              <p className="helper">
                Andamento incassi, chiusure di cassa, report per serata e per bar.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>

          {/* Staff & ruoli */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">S</p>
              <h3 className="h5">Staff &amp; ruoli</h3>
              <p className="helper">
                Ruoli, permessi, turni e accessi alla console per lo staff.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>

          {/* Report & analytics */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">R</p>
              <h3 className="h5">Report &amp; analytics</h3>
              <p className="helper">
                Statistiche su ingressi, tavoli, consumazioni e performance delle
                serate.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>

          {/* Impostazioni locale */}
          <article className="card panel glass">
            <div className="card-body stack-sm">
              <p className="label">I</p>
              <h3 className="h5">Impostazioni locale</h3>
              <p className="helper">
                Dati del club, loghi, orari, metodi di pagamento e integrazioni.
              </p>
              <button className="link-btn">Entra nel modulo →</button>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
