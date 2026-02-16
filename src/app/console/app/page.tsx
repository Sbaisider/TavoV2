// src/app/console/app/page.tsx
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { tenants, userTenants } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { readSession } from "@/lib/auth";
import ModuleCard from "./ModuleCard";

type CurrentTenant = {
  id: string;
  name: string;
  status: string | null;
  createdAt: Date | null;
};

async function loadCurrentTenant(): Promise<CurrentTenant> {
  // Usa readSession() per uniformità - legge JWT e decodifica
  const session = await readSession();
  
  if (!session) {
    redirect("/console/login");
  }

  // Leggi tenantId dal JWT tid
  const tenantId = session.tid;
  
  if (!tenantId) {
    // utente loggato ma nessun locale scelto
    redirect("/console/select-tenant");
  }

  const userId = session.id;

  // 1) prova a trovare il tenant tramite userTenants (multi-tenant "vero")
  const viaMemberships = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      status: tenants.status,
      createdAt: tenants.createdAt,
    })
    .from(userTenants)
    .innerJoin(tenants, eq(userTenants.tenantId, tenants.id))
    .where(
      and(
        eq(userTenants.userId, userId),
        eq(userTenants.tenantId, tenantId!)
      )
    )
    .limit(1);

  let t = viaMemberships[0];

  // 2) fallback: sei owner diretto del tenant?
  if (!t) {
    const viaOwner = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        status: tenants.status,
        createdAt: tenants.createdAt,
      })
      .from(tenants)
      .where(
        and(eq(tenants.id, tenantId!), eq(tenants.ownerUserId, userId))
      )
      .limit(1);

    t = viaOwner[0];
  }

  // 3) se ancora nulla, qualcosa non torna → torna alla scelta locale
  if (!t) {
    redirect("/console/select-tenant");
  }

  return t;
}

function computeStatusBadge(status: string | null) {
  const s = (status || "").toLowerCase();
  if (s === "approved") {
    return {
      label: "Approved",
      className: "badge badge-success",
    };
  }
  if (s === "pending") {
    return {
      label: "In attesa",
      className: "badge badge-warning",
    };
  }
  if (s === "rejected") {
    return {
      label: "Rifiutata",
      className: "badge badge-danger",
    };
  }
  return {
    label: "Sconosciuto",
    className: "badge",
  };
}

export default async function ConsoleDashboardPage() {
  const tenant = await loadCurrentTenant();
  const status = computeStatusBadge(tenant.status);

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
              {tenant.name}
            </h2>
            <p className="helper" style={{ margin: 0 }}>
              Stato:{" "}
              <span className={status.className}>{status.label}</span>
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
            <Link href="/console/app/events?create=1" className="btn btn-primary">
              Nuova serata
            </Link>
            <Link href="/console/app/piantina" className="btn pill">Apri piantina</Link>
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
          <ModuleCard
            label="P"
            title="Piantina tavoli"
            description="Mappa interattiva, prenotazioni e stato dei tavoli in tempo reale."
            href="/console/app/piantina"
          />

          <ModuleCard
            label="S"
            title="Serate & Eventi"
            description="Crea serate, gestisci liste, biglietti, ospiti e capienza del locale."
            href="/console/app/events"
          />

          <ModuleCard
            label="PR"
            title="Liste PR"
            description="Gestisci le tue liste PR, crea inviti e monitora le performance."
            href="/console/app/pr"
          />

          <ModuleCard
            label="M"
            title="Magazzino"
            description="Scarichi ai bar, movimenti, giacenze, ordini, inventario, alert scorte."
            href="/console/app/magazzino"
          />

          <ModuleCard
            label="B"
            title="Bar Manager"
            description="Gestisci bar e assortimento prodotti per ogni bar. Solo i prodotti in assortimento sono usabili per quel bar."
            href="/console/app/bars"
          />

          <ModuleCard
            label="C"
            title="Cassa & incassi"
            description="Andamento incassi, chiusure di cassa, report per serata e per bar."
            disabled
          />

          <ModuleCard
            label="S"
            title="Staff & ruoli"
            description="Ruoli, permessi, turni e accessi alla console per lo staff."
            disabled
          />

          <ModuleCard
            label="R"
            title="Report & analytics"
            description="Statistiche su ingressi, tavoli, consumazioni e performance delle serate."
            disabled
          />

          <ModuleCard
            label="I"
            title="Impostazioni locale"
            description="Dati del club, loghi, orari, metodi di pagamento e integrazioni."
            href="/console/app/settings"
          />
        </div>
      </section>
    </div>
  );
}
