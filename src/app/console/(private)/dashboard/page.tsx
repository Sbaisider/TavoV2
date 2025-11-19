// src/app/console/dashboard/page.tsx
import { redirect } from "next/navigation";
import Link from "next/link";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { and, count, eq, gte, lte } from "drizzle-orm";
import { events, userTenants, userRoles, tenants } from "@/db/schema";

export default async function DashboardPage() {
  const s = await readSession();
  if (!s?.tid) redirect("/console/tenants/select");

  const [t] = await db
    .select({ name: tenants.name })
    .from(tenants)
    .where(eq(tenants.id, s.tid))
    .limit(1);

  const discoName = t?.name || "—";

  const now = new Date();
  const in14 = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const [{ c: staff = 0 }] =
    await db.select({ c: count() }).from(userTenants).where(eq(userTenants.tenantId, s.tid));

  const [{ c: roles = 0 }] =
    await db.select({ c: count() }).from(userRoles).where(eq(userRoles.tenantId, s.tid));

  const upcoming = await db
    .select({ id: events.id, name: events.name, date: events.date, status: events.status })
    .from(events)
    .where(and(eq(events.tenantId, s.tid), gte(events.date, now), lte(events.date, in14)))
    .orderBy(events.date);

  return (
    <>
      {/* Testata */}
      <header className="stack-sm">
        <h1 className="h1" style={{ margin: 0, display: "flex", alignItems: "baseline", gap: 12 }}>
          Dashboard
          <span className="small" style={{ fontWeight: 500 }}>{discoName}</span>
        </h1>
      </header>

      {/* KPI */}
      <div className="grid grid-3">
        <Kpi title="Staff registrato" value={staff} />
        <Kpi title="Assegnazioni di ruolo" value={roles} />
        <Kpi title="Eventi prossimi 14 giorni" value={upcoming.length} />
      </div>

      {/* Eventi in arrivo */}
      <section className="stack">
        <h2 className="h2">Eventi in arrivo</h2>

        {upcoming.length === 0 ? (
          <div className="glass">
            <p className="small" style={{ margin: 0 }}>Nessun evento programmato.</p>
          </div>
        ) : (
          <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {upcoming.map(ev => (
              <li
                key={ev.id}
                className="glass"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <div className="stack-sm">
                  <div style={{ fontWeight: 700 }}>{ev.name}</div>
                  <div className="small" style={{ opacity: 0.85 }}>
                    {new Date(ev.date!).toLocaleString("it-IT")}
                  </div>
                </div>
                <span className="small" style={{ opacity: 0.9 }}>{ev.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Footer incollato in fondo, senza bordino orrendo */}
      <footer className="site-footer" style={{ marginTop: "auto", borderTop: "none" }}>
        <div className="container" style={{ display: "flex", justifyContent: "right", gap: 16, flexWrap: "wrap" }}>
          <div style={{ color: "var(--muted)" }}>
            © {new Date().getFullYear()} Tavò — gestionale per club
          </div>
        </div>
      </footer>
    </>
  );
}

/* === COMPONENTI ====================================================== */

function Kpi({ title, value }: { title: string; value: number }) {
  return (
    <div className="glass">
      <div className="small" style={{ opacity: 0.8 }}>{title}</div>
      <div className="h2" style={{ marginTop: 6 }}>{value}</div>
    </div>
  );
}

function Tile(
  { href, title, desc, icon }: { href: string; title: string; desc: string; icon: IconName }
) {
  return (
    <Link href={href} className="glass tile" style={{ display: "block" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Icon name={icon} />
        <div>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>{title}</div>
          <div className="small" style={{ opacity: 0.85 }}>{desc}</div>
        </div>
      </div>
    </Link>
  );
}

/* === ICONE =========================================================== */
type IconName = "table" | "cocktail" | "roles" | "gear" | "box" | "search";

function Icon({ name, className }: { name: IconName; className?: string }) {
  const common: React.SVGProps<SVGSVGElement> = {
    width: 24, height: 24, viewBox: "0 0 24 24",
    fill: "none", stroke: "currentColor", strokeWidth: 2,
    strokeLinecap: "round", strokeLinejoin: "round",
    className: `icon${className ? ` ${className}` : ""}`,
    "aria-hidden": true, focusable: false, xmlns: "http://www.w3.org/2000/svg",
  };

  switch (name) {
    case "table":
      return (<svg {...common}><rect x="3" y="6" width="18" height="4" rx="1" /><path d="M7 10v8M17 10v8M3 14h18" /></svg>);
    case "cocktail":
      return (<svg {...common}><path d="M3 5h18" /><path d="M19 5l-7 7-7-7" /><path d="M12 12v6" /><path d="M9 21h6" /></svg>);
    case "roles":
      return (<svg {...common}><circle cx="9" cy="8" r="3" /><path d="M2 20a7 7 0 0 1 14 0" /><rect x="15" y="4" width="7" height="7" rx="1" /><path d="M16.5 7.5h4" /></svg>);
    case "gear":
      return (<svg {...common}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .39 1.75l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06A1.6 1.6 0 0 0 15.9 19a1.6 1.6 0 0 0-1.4 1.58V21a2 2 0 0 1-4 0v-.17A1.6 1.6 0 0 0 9.1 19a1.6 1.6 0 0 0-1.86.63l-.06.06A2 2 0 1 1 4.35 16.9l.06-.06A1.6 1.6 0 0 0 4.9 15.1 1.6 1.6 0 0 0 3.32 14H3a2 2 0 0 1 0-4h.17A1.6 1.6 0 0 0 4.9 9.1a1.6 1.6 0 0 0-.49-1.74l-.06-.06A2 2 0 1 1 7.18 4.47l.06.06A1.6 1.6 0 0 0 9.1 4.9 1.6 1.6 0 0 0 10.68 3.32V3a2 2 0 0 1 4 0v.17A1.6 1.6 0 0 0 15.9 4.9c.45 0 .88-.18 1.21-.51l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06c-.33.33-.51.76-.51 1.21 0 .58.23 1.13.65 1.55.33.33.76.52 1.22.58" /></svg>);
    case "box":
      return (<svg {...common}><path d="M12 2l8 4-8 4-8-4 8-4Z" /><path d="M4 6v8l8 4 8-4V6" /><path d="M12 10v8" /></svg>);
    case "search":
      return (<svg {...common}><circle cx="11" cy="11" r="6" /><path d="M20 20l-3.5-3.5" /></svg>);
    default:
      return null;
  }
}


