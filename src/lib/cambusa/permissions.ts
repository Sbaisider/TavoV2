import { CambusaOrdersErrorCode } from "@/lib/cambusa/error-codes";

/**
 * Ruoli membership reali (`memberships.role` / session).
 * Cameriere ≈ `staff`, cambusiere ≈ `cambusa`.
 */
export type TenantMembershipRole =
  | "owner"
  | "admin"
  | "manager"
  | "staff"
  | "cambusa"
  | "cassa"
  | "pr"
  | "customer";

/** Fasi ordine serata (vocabolario dominio; la persistenza arriverà nelle fasi successive). */
export type CambusaOrderPhase =
  | "BOZZA"
  | "INVIATO"
  | "IN_CAMBUSA"
  | "PREPARAZIONE"
  | "TERMINATO"
  | "ANNULLATO";

export const CambusaOperation = {
  CREATE_ORDER_WAITER: "CREATE_ORDER_WAITER",
  CREATE_ORDER_CAMBUSA: "CREATE_ORDER_CAMBUSA",
  ACQUIRE_DRAFT_LOCK: "ACQUIRE_DRAFT_LOCK",
  MODIFY_BOZZA: "MODIFY_BOZZA",
  DELETE_BOZZA: "DELETE_BOZZA",
  SEND_ORDER: "SEND_ORDER",
  VIEW_ORDER: "VIEW_ORDER",
  LIST_ORDERS_EVENT: "LIST_ORDERS_EVENT",
  MODIFY_SENT_ORDER: "MODIFY_SENT_ORDER",
  CANCEL_SENT_ORDER: "CANCEL_SENT_ORDER",
  PREPARE_TAKE_CHARGE: "PREPARE_TAKE_CHARGE",
  MARK_TERMINATO: "MARK_TERMINATO",
  CHANGE_ORDER_STATUS_ADMIN: "CHANGE_ORDER_STATUS_ADMIN",
  READ_TABLE_BUDGET_CONSUMED: "READ_TABLE_BUDGET_CONSUMED",
  VIEW_ORDER_AUDIT: "VIEW_ORDER_AUDIT",
  /** Allineato a `RESERVATION_CREATE_ROLES`: aggiornamento/eliminazione prenotazioni e patch legate alla serata. */
  MANAGE_TABLE_RESERVATIONS: "MANAGE_TABLE_RESERVATIONS",
} as const;

export type CambusaOperationId = (typeof CambusaOperation)[keyof typeof CambusaOperation];

export type CambusaPermissionContext = {
  membershipRole: TenantMembershipRole;
  sessionUserId: string;
  orderPhase?: CambusaOrderPhase;
  holdsDraftLock?: boolean;
  orderCreatedByUserId?: string | null;
};

export type CambusaPermissionResult =
  | { allowed: true }
  | { allowed: false; code: string; message: string };

const ADMIN_LIKE: ReadonlySet<TenantMembershipRole> = new Set(["owner", "admin", "manager"]);

function isAdminLike(role: TenantMembershipRole): boolean {
  return ADMIN_LIKE.has(role);
}

function isStaff(role: TenantMembershipRole): boolean {
  return role === "staff";
}

function isCambusa(role: TenantMembershipRole): boolean {
  return role === "cambusa";
}

function deny(
  code: string,
  message: string
): { allowed: false; code: string; message: string } {
  return { allowed: false, code, message };
}

const PHASE_AFTER_BOZZA: ReadonlySet<CambusaOrderPhase> = new Set([
  "INVIATO",
  "IN_CAMBUSA",
  "PREPARAZIONE",
]);

const TERMINAL_PHASES: ReadonlySet<CambusaOrderPhase> = new Set(["TERMINATO", "ANNULLATO"]);

/**
 * Valuta se il ruolo e il contesto consentono l'operazione Cambusa/ordini serata.
 * Da usare nelle route/service prima delle mutate (Fase 1+); Fase 0 definisce solo policy centralizzata.
 */
export function canPerformCambusaOperation(
  operation: CambusaOperationId,
  ctx: CambusaPermissionContext
): CambusaPermissionResult {
  const { membershipRole: role, sessionUserId, orderPhase, holdsDraftLock, orderCreatedByUserId } =
    ctx;

  const requirePhase = (p: CambusaOrderPhase | undefined): p is CambusaOrderPhase =>
    p !== undefined;

  switch (operation) {
    case CambusaOperation.CREATE_ORDER_WAITER:
      if (isStaff(role)) return { allowed: true };
      return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo lo staff sala può creare ordini da tavolo.");

    case CambusaOperation.CREATE_ORDER_CAMBUSA:
      if (isCambusa(role)) return { allowed: true };
      return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo il ruolo cambusa può creare ordini da cambusa.");

    case CambusaOperation.ACQUIRE_DRAFT_LOCK:
      if (!isStaff(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo lo staff sala può acquisire il lock bozza.");
      }
      if (!requirePhase(orderPhase) || orderPhase !== "BOZZA") {
        return deny(
          CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE,
          "Il lock bozza è ammesso solo in fase BOZZA."
        );
      }
      return { allowed: true };

    case CambusaOperation.MODIFY_BOZZA:
      if (!isStaff(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo lo staff sala può modificare una bozza.");
      }
      if (!holdsDraftLock) {
        return deny(
          CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER,
          "Serve il lock bozza attivo sulla sessione corrente."
        );
      }
      if (!requirePhase(orderPhase) || orderPhase !== "BOZZA") {
        return deny(
          CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE,
          "Modifica bozza consentita solo in fase BOZZA."
        );
      }
      return { allowed: true };

    case CambusaOperation.DELETE_BOZZA:
      if (!isStaff(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo lo staff sala può eliminare una bozza.");
      }
      if (!requirePhase(orderPhase) || orderPhase !== "BOZZA") {
        return deny(
          CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE,
          "Eliminazione bozza consentita solo in fase BOZZA."
        );
      }
      if (!holdsDraftLock && orderCreatedByUserId !== sessionUserId) {
        return deny(
          CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER,
          "Serve lock bozza o essere il creatore dell'ordine."
        );
      }
      return { allowed: true };

    case CambusaOperation.SEND_ORDER:
      if (!isStaff(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo lo staff sala può inviare l'ordine.");
      }
      if (!holdsDraftLock) {
        return deny(
          CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER,
          "Serve il lock bozza per inviare l'ordine."
        );
      }
      if (!requirePhase(orderPhase) || orderPhase !== "BOZZA") {
        return deny(
          CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE,
          "Invio consentito solo da BOZZA."
        );
      }
      return { allowed: true };

    case CambusaOperation.VIEW_ORDER:
      if (isStaff(role) || isCambusa(role) || isAdminLike(role) || role === "cassa") {
        return { allowed: true };
      }
      return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Ruolo non autorizzato alla lettura ordine.");

    case CambusaOperation.LIST_ORDERS_EVENT:
      if (isCambusa(role) || isAdminLike(role)) {
        return { allowed: true };
      }
      return deny(
        CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE,
        "La lista ordini serata è riservata a cambusa e direzione."
      );

    case CambusaOperation.MODIFY_SENT_ORDER:
      if (!isCambusa(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo cambusa può modificare ordini inviati.");
      }
      if (!requirePhase(orderPhase) || !PHASE_AFTER_BOZZA.has(orderPhase) || TERMINAL_PHASES.has(orderPhase)) {
        return deny(
          CambusaOrdersErrorCode.MODIFICATION_NOT_ALLOWED,
          "Modifica non ammessa per questa fase ordine."
        );
      }
      return { allowed: true };

    case CambusaOperation.CANCEL_SENT_ORDER:
      if (isCambusa(role)) {
        if (
          !requirePhase(orderPhase) ||
          orderPhase === "BOZZA" ||
          !PHASE_AFTER_BOZZA.has(orderPhase) ||
          TERMINAL_PHASES.has(orderPhase)
        ) {
          return deny(
            CambusaOrdersErrorCode.CANCELLATION_NOT_ALLOWED,
            "Annullamento non ammesso nello stato corrente."
          );
        }
        return { allowed: true };
      }
      if (isStaff(role)) {
        if (orderCreatedByUserId !== sessionUserId) {
          return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Il cameriere può annullare solo i propri ordini inviati.");
        }
        if (
          !requirePhase(orderPhase) ||
          orderPhase === "BOZZA" ||
          !PHASE_AFTER_BOZZA.has(orderPhase) ||
          TERMINAL_PHASES.has(orderPhase)
        ) {
          return deny(
            CambusaOrdersErrorCode.CANCELLATION_NOT_ALLOWED,
            "Annullamento non ammesso nello stato corrente."
          );
        }
        return { allowed: true };
      }
      return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Ruolo non autorizzato ad annullare l'ordine.");

    case CambusaOperation.PREPARE_TAKE_CHARGE:
      if (!isCambusa(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo cambusa può prendere in carico l'ordine.");
      }
      if (!requirePhase(orderPhase) || (orderPhase !== "INVIATO" && orderPhase !== "IN_CAMBUSA")) {
        return deny(
          CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE,
          "Operazione ammessa tra INVIATO e presa in carico in cambusa."
        );
      }
      return { allowed: true };

    case CambusaOperation.MARK_TERMINATO:
      if (!(isCambusa(role) || isAdminLike(role))) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo cambusa o direzione possono chiudere l'ordine.");
      }
      if (
        !requirePhase(orderPhase) ||
        orderPhase === "BOZZA" ||
        orderPhase === "ANNULLATO" ||
        orderPhase === "TERMINATO"
      ) {
        return deny(
          CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE,
          "Stato ordine non compatibile con TERMINATO."
        );
      }
      return { allowed: true };

    case CambusaOperation.CHANGE_ORDER_STATUS_ADMIN:
      if (!isAdminLike(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Solo la direzione può forzare il cambio stato.");
      }
      return { allowed: true };

    case CambusaOperation.READ_TABLE_BUDGET_CONSUMED:
      if (isCambusa(role) || isAdminLike(role)) {
        return { allowed: true };
      }
      return deny(
        CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE,
        "Lettura budget/consumato non consentita per questo ruolo."
      );

    case CambusaOperation.VIEW_ORDER_AUDIT:
      if (!isAdminLike(role)) {
        return deny(CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE, "Storico/audit ordini riservato alla direzione.");
      }
      return { allowed: true };

    case CambusaOperation.MANAGE_TABLE_RESERVATIONS:
      if (role === "owner" || role === "manager") {
        return { allowed: true };
      }
      return deny(
        CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE,
        "Solo owner o manager possono gestire le prenotazioni tavolo per questa API."
      );

    default: {
      const _exhaustive: never = operation;
      return deny(CambusaOrdersErrorCode.INVALID_PAYLOAD, `Operazione non riconosciuta: ${_exhaustive}`);
    }
  }
}
