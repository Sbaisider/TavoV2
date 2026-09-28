/**
 * TS-1.2 — Enumeratore delle route tenant-scoped.
 *
 * Elenca ogni route.ts sotto src/app/api/club/[clubSlug]/** più le route con
 * tenantId in query/body (events, formats, locations, tables, floorplans,
 * floorplan-requests), con i metodi HTTP esportati e lo stato di conversione
 * a withTenantRoute.
 *
 * Uso: pnpm exec tsx scripts/list-tenant-routes.ts [--json] [--pending]
 * Exit code 1 con --pending se esistono route non ancora convertite (usato
 * come check dei criteri di accettazione a fine epica).
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const CLUB_DIR = path.join(ROOT, "src/app/api/club/[clubSlug]");
/** Route fuori da /api/club che ricevono il tenant via query/body (S6). */
const TENANT_ID_DIRS = [
  "src/app/api/events",
  "src/app/api/formats",
  "src/app/api/locations",
  "src/app/api/tables",
  "src/app/api/floorplans",
  "src/app/api/floorplan-requests",
];

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export type TenantRouteInfo = {
  /** Percorso relativo alla root del repo, con /. */
  file: string;
  group: "club" | "tenantId";
  methods: string[];
  wrapped: boolean;
};

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (entry.name === "route.ts") out.push(p);
  }
  return out;
}

function analyze(file: string, group: TenantRouteInfo["group"]): TenantRouteInfo {
  const src = fs.readFileSync(file, "utf8");
  const methods = METHODS.filter((m) =>
    new RegExp(`export\\s+(async\\s+function\\s+${m}\\b|const\\s+${m}\\s*=)`).test(src)
  );
  return {
    file: path.relative(ROOT, file).replace(/\\/g, "/"),
    group,
    methods,
    wrapped: /withTenantRoute\s*[<(]/.test(src),
  };
}

export function listTenantRoutes(): TenantRouteInfo[] {
  const club = walk(CLUB_DIR).map((f) => analyze(f, "club"));
  const byId = TENANT_ID_DIRS.flatMap((d) => walk(path.join(ROOT, d))).map((f) =>
    analyze(f, "tenantId")
  );
  return [...club, ...byId].sort((a, b) => a.file.localeCompare(b.file));
}

if (require.main === module) {
  const routes = listTenantRoutes();
  const pending = routes.filter((r) => !r.wrapped);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(routes, null, 2));
  } else {
    for (const r of routes) {
      console.log(
        `${r.wrapped ? "✓" : "·"} [${r.group}] ${r.file} — ${r.methods.join(",") || "nessun metodo"}`
      );
    }
    console.log(
      `\nTotale: ${routes.length} route (${routes.filter((r) => r.group === "club").length} club + ${
        routes.filter((r) => r.group === "tenantId").length
      } tenantId) — convertite: ${routes.length - pending.length}, da convertire: ${pending.length}`
    );
  }
  if (process.argv.includes("--pending") && pending.length > 0) {
    process.exit(1);
  }
}
