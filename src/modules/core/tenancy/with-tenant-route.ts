/**
 * TS-1.2 — withTenantRoute: guardia unica per le route API che lavorano su
 * dati di un tenant (G-01..G-05, G-13, G-15).
 *
 * Ordine fisso dei controlli, identico per tutte le route:
 *   1. requestId (header x-request-id o nuovo)
 *   2. sessione fresca (revoca utenti e device PIN — requireFreshAuth)
 *   3. risoluzione del tenant (slug nel path, oppure tenantId in query/body)
 *   4. membership attiva sul tenant (prima degli entitlement: un non-membro
 *      riceve 403, mai informazioni sullo stato del tenant)
 *   5. modulo attivo e tenant non sospeso (requireModule → 403 / 423)
 *   6. feature di piano opzionale (requireFeature → 403)
 *   7. ruoli (costanti di src/lib/session.ts) o gate approver
 *   8. rate limit opzionale (429 con Retry-After)
 *   9. idempotenza opzionale (header Idempotency-Key)
 *
 * L'handler riceve un contesto tipizzato già risolto e gira dentro
 * runWithRequestContext; ogni risposta (successo o errore) porta x-request-id.
 *
 * Node-only: non importarlo dal middleware edge.
 */
import { NextRequest, NextResponse } from "next/server";
import { jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireMembership, type MembershipContext } from "@/lib/rbac";
import { canApproveRequests, type SessionPayload } from "@/lib/session";
import {
  requireModule,
  requireFeature,
  type TenantEntitlements,
  type EntitlementErrorCode,
} from "@/modules/core/entitlements/entitlements.service";
import type { FeatureKey, ModuleKey } from "@/modules/core/entitlements/registry";
import { checkRateLimit } from "@/lib/rate-limit";
import { withIdempotency } from "@/lib/idempotency";
import { reportError } from "@/lib/error-reporter";
import * as tenantsRepo from "@/repos/tenants.repo";
import { runWithRequestContext } from "./request-context";

/** Messaggi standard per i codici entitlement (il denial non porta messaggi). */
const ENTITLEMENT_MESSAGES: Record<EntitlementErrorCode, string> = {
  TENANT_NOT_FOUND: "Club non trovato",
  TENANT_SUSPENDED: "Account sospeso: contatta l'assistenza",
  MODULE_NOT_ACTIVE: "Modulo non incluso nel piano",
  FEATURE_NOT_INCLUDED: "Funzionalità non inclusa nel piano",
  LIMIT_REACHED: "Limite del piano raggiunto",
};

export type TenantRouteContext<P = Record<string, string>> = {
  requestId: string;
  session: SessionPayload;
  userId: string;
  tenant: { id: string; name: string; slug: string; status: string; plan: string };
  membership: MembershipContext["membership"];
  entitlements: TenantEntitlements;
  /** Params della route già await-ati. */
  params: P;
};

/** L'handler può restituire anche una Response pura (es. stream SSE, file). */
export type TenantRouteHandler<P> = (
  request: NextRequest,
  ctx: TenantRouteContext<P>
) => Promise<Response>;

export type TenantRouteOptions = {
  /** Modulo richiesto (default: "club"). */
  module?: ModuleKey;
  /** Feature di piano richiesta oltre al modulo. */
  feature?: FeatureKey;
  /**
   * Ruoli ammessi (costanti di src/lib/session.ts — mai array letterali nuovi).
   * Omesso: basta la membership. Alternativa: `approver: true`.
   */
  roles?: readonly string[];
  /** Gate approver (owner/admin/manager via canApproveRequests) — assorbe resolveClubApprover. */
  approver?: boolean;
  /** Messaggio del 403 di ruolo, per conservare i testi esistenti delle route. */
  roleMessage?: string;
  /**
   * Da dove arriva il tenant: slug nel path (default), tenantId in query/body,
   * oppure "resolver" per le route-figlie che lo derivano dalla risorsa
   * (es. DELETE /api/events/[eventId] → tenant dell'evento).
   */
  tenantFrom?: "path" | "query" | "body" | "resolver";
  /** Nome del param/campo: default "clubSlug" (path) o "tenantId" (query/body). */
  tenantParam?: string;
  /**
   * Con tenantFrom "resolver": restituisce il tenantId della risorsa o null
   * (→ 404, stessa risposta di una risorsa inesistente: niente leak cross-tenant).
   * Deve essere una PURA lookup (repo by id), mai contenere logica di autorizzazione.
   */
  tenantResolver?: (
    request: NextRequest,
    params: Record<string, string>
  ) => Promise<string | null> | string | null;
  /** Rate limit per route: chiave = scope + tenant (+ utente con keyBy: "user"). */
  rateLimit?: { scope: string; limit: number; windowMs: number; keyBy?: "tenant" | "user" };
  /** Idempotenza su mutazioni critiche (header Idempotency-Key). */
  idempotency?: { scope: string };
};

function errorResponse(
  code: string,
  message: string,
  requestId: string,
  status: number,
  extraHeaders?: Record<string, string>
): NextResponse {
  const res = NextResponse.json(jsonErrorStructured(code, message, requestId), { status });
  res.headers.set("x-request-id", requestId);
  for (const [k, v] of Object.entries(extraHeaders ?? {})) res.headers.set(k, v);
  return res;
}

async function resolveTenant(
  request: NextRequest,
  params: Record<string, string>,
  opts: TenantRouteOptions
): Promise<Awaited<ReturnType<typeof tenantsRepo.findBySlug>> | "BAD_BODY" | "MISSING" | null> {
  const from = opts.tenantFrom ?? "path";
  if (from === "path") {
    const slug = params[opts.tenantParam ?? "clubSlug"];
    if (!slug) return null;
    return tenantsRepo.findBySlug(slug);
  }
  if (from === "query") {
    const id = request.nextUrl.searchParams.get(opts.tenantParam ?? "tenantId");
    if (!id) return "MISSING";
    return tenantsRepo.findById(id);
  }
  if (from === "resolver") {
    const id = await opts.tenantResolver?.(request, params);
    if (!id) return null;
    return tenantsRepo.findById(id);
  }
  // body: clone per non consumare lo stream dell'handler.
  try {
    const body = (await request.clone().json()) as Record<string, unknown> | null;
    const id = body?.[opts.tenantParam ?? "tenantId"];
    if (typeof id !== "string" || id.length === 0) return "MISSING";
    return tenantsRepo.findById(id);
  } catch {
    return "BAD_BODY";
  }
}

/**
 * Avvolge un handler di route API tenant-scoped con la catena di guardie standard.
 *
 *   export const GET = withTenantRoute({ roles: FINANCE_READ_ROLES }, async (request, ctx) => { ... });
 */
export function withTenantRoute<P extends Record<string, string> = Record<string, string>>(
  opts: TenantRouteOptions,
  handler: TenantRouteHandler<P>
): (request: NextRequest, routeCtx: { params: Promise<P> }) => Promise<Response> {
  return async function tenantRoute(request, routeCtx) {
    const requestId = getOrCreateRequestId(request.headers);
    try {
      return await guardedRoute(request, routeCtx, requestId);
    } catch (err) {
      // H6 (assorbe withApiErrorHandling): mai stack trace grezze al client.
      await reportError(err, {
        requestId,
        route: request.nextUrl.pathname,
        method: request.method,
      });
      return errorResponse("INTERNAL", "Errore interno del server", requestId, 500);
    }
  };

  async function guardedRoute(
    request: NextRequest,
    routeCtx: { params: Promise<P> },
    requestId: string
  ): Promise<Response> {
    // 2. Sessione fresca (revoca utenti + device PIN).
    const auth = await requireFreshAuth(request);
    if (!auth.session) {
      return errorResponse("UNAUTHORIZED", "Sessione richiesta", requestId, 401);
    }
    const session = auth.session;

    // 3. Tenant.
    const params = ((await routeCtx?.params) ?? {}) as P;
    const tenant = await resolveTenant(request, params, opts);
    if (tenant === "BAD_BODY") {
      return errorResponse("BAD_REQUEST", "JSON non valido", requestId, 400);
    }
    if (tenant === "MISSING") {
      return errorResponse(
        "BAD_REQUEST",
        `${opts.tenantParam ?? "tenantId"} is required`,
        requestId,
        400
      );
    }
    if (!tenant) {
      return errorResponse("NOT_FOUND", "Club non trovato", requestId, 404);
    }

    // 4. Membership PRIMA degli entitlement: un non-membro vede sempre 403.
    const mctx = await requireMembership(tenant.id, session);
    if (!mctx) {
      return errorResponse("FORBIDDEN", "Accesso al club negato", requestId, 403);
    }

    // 5. Modulo attivo + tenant non sospeso.
    const moduleKey: ModuleKey = opts.module ?? "club";
    const moduleResult = await requireModule(tenant.id, moduleKey);
    if (!moduleResult.ok) {
      return errorResponse(
        moduleResult.code,
        ENTITLEMENT_MESSAGES[moduleResult.code],
        requestId,
        moduleResult.httpStatus
      );
    }

    // 6. Feature di piano.
    if (opts.feature) {
      const featureResult = await requireFeature(tenant.id, opts.feature);
      if (!featureResult.ok) {
        return errorResponse(
          featureResult.code,
          ENTITLEMENT_MESSAGES[featureResult.code],
          requestId,
          featureResult.httpStatus
        );
      }
    }

    // 7. Ruoli / approver.
    if (opts.approver && !canApproveRequests(mctx.membership.role)) {
      return errorResponse(
        "FORBIDDEN",
        opts.roleMessage ?? "Solo owner, admin o manager possono gestire il team",
        requestId,
        403
      );
    }
    if (opts.roles && !opts.roles.includes(mctx.membership.role)) {
      return errorResponse("FORBIDDEN", opts.roleMessage ?? "Ruolo non autorizzato", requestId, 403);
    }

    // 8. Rate limit.
    if (opts.rateLimit) {
      const suffix = opts.rateLimit.keyBy === "user" ? `:${session.uid}` : "";
      const rl = checkRateLimit(`${opts.rateLimit.scope}:${tenant.id}${suffix}`, {
        limit: opts.rateLimit.limit,
        windowMs: opts.rateLimit.windowMs,
      });
      if (!rl.allowed) {
        return errorResponse("RATE_LIMITED", "Troppe richieste, riprova tra poco", requestId, 429, {
          "retry-after": String(rl.retryAfterSeconds),
        });
      }
    }

    // 9. Contesto + idempotenza + handler.
    const ctx: TenantRouteContext<P> = {
      requestId,
      session,
      userId: session.uid,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        status: tenant.status,
        plan: tenant.plan,
      },
      membership: mctx.membership,
      entitlements: moduleResult.entitlements,
      params,
    };

    const invoke = (): Promise<Response> => handler(request, ctx);
    // withIdempotency lavora su NextResponse (serializza il body JSON): le route
    // con idempotenza sono sempre JSON, mai stream — il cast è sicuro.
    const produce = opts.idempotency
      ? (): Promise<Response> =>
          withIdempotency(
            request,
            { scope: opts.idempotency!.scope, tenantId: tenant.id, userId: session.uid, requestId },
            invoke as () => Promise<NextResponse>
          )
      : invoke;

    const response = await runWithRequestContext(
      {
        requestId,
        tenantId: tenant.id,
        userId: session.uid,
        via: session.via,
        module: moduleKey,
      },
      produce
    );
    response.headers.set("x-request-id", requestId);
    return response;
  }
}
