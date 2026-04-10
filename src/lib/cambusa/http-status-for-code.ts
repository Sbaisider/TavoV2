import { LIVE_CONTEXT_CODES } from "@/services/events/live-context.service";
import {
  VENUE_TABLE_ALREADY_HELD_CODE,
  VENUE_TABLE_LOCATION_MISMATCH_CODE,
} from "@/services/club-tables-audit.service";
import {
  RESERVATION_NOT_OPERABLE_CODE,
  RESERVATION_STATUS_TRANSITION_INVALID_CODE,
} from "@/services/reservation-status-machine";
import {
  RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE,
  RESERVATION_STALE_WRITE_CODE,
  LIVE_TABLE_STALE_WRITE_CODE,
  LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE,
} from "@/lib/optimistic-write-codes";
import { CambusaOrdersErrorCode } from "@/lib/cambusa/error-codes";
import { RESERVATION_NOT_FOUND_CODE } from "@/lib/reservation-error-codes";

/**
 * Risolve lo status HTTP per un codice errore applicativo già emesso da service/route.
 * Mantiene la semantica storica delle route prenotazioni/live (es. 409 su contesto serata chiuso).
 */
export function getHttpStatusForAppErrorCode(code: string): number {
  switch (code) {
    case CambusaOrdersErrorCode.UNAUTHORIZED:
      return 401;

    case CambusaOrdersErrorCode.FORBIDDEN:
    case CambusaOrdersErrorCode.ROLE_NOT_AUTHORIZED:
    case CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_ROLE:
      return 403;

    case CambusaOrdersErrorCode.NOT_FOUND:
    case CambusaOrdersErrorCode.ORDER_NOT_FOUND:
    case CambusaOrdersErrorCode.VENUE_TABLE_NOT_FOUND:
    case CambusaOrdersErrorCode.EVENT_NOT_FOUND:
    case CambusaOrdersErrorCode.PRODUCT_NOT_FOUND:
    case CambusaOrdersErrorCode.USER_NOT_FOUND:
    case CambusaOrdersErrorCode.RELATED_RESOURCE_MISSING:
    case LIVE_CONTEXT_CODES.EVENT_NOT_FOUND:
    case RESERVATION_NOT_FOUND_CODE:
      return 404;

    case RESERVATION_STALE_WRITE_CODE:
    case LIVE_TABLE_STALE_WRITE_CODE:
    case LIVE_CONTEXT_CODES.NO_ACTIVE_EVENT:
    case LIVE_CONTEXT_CODES.EVENT_NOT_OPEN:
    case LIVE_CONTEXT_CODES.EVENT_CLOSED:
    case LIVE_CONTEXT_CODES.EVENT_NOT_OPERABLE:
    case VENUE_TABLE_ALREADY_HELD_CODE:
    case VENUE_TABLE_LOCATION_MISMATCH_CODE:
    case RESERVATION_NOT_OPERABLE_CODE:
    case CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER:
    case CambusaOrdersErrorCode.STALE_WRITE:
    case CambusaOrdersErrorCode.ORDER_VERSION_CONFLICT:
    case CambusaOrdersErrorCode.IDEMPOTENCY_CONFLICT:
    case CambusaOrdersErrorCode.ORDER_ALREADY_SENT:
    case CambusaOrdersErrorCode.ORDER_ALREADY_TERMINATED:
    case CambusaOrdersErrorCode.ORDER_ALREADY_CANCELLED:
    case CambusaOrdersErrorCode.TENANT_MISMATCH:
    case CambusaOrdersErrorCode.EVENT_MISMATCH:
      return 409;

    case CambusaOrdersErrorCode.OPERATION_NOT_ALLOWED_CURRENT_STATE:
    case CambusaOrdersErrorCode.MODIFICATION_NOT_ALLOWED:
    case CambusaOrdersErrorCode.CANCELLATION_NOT_ALLOWED:
    case CambusaOrdersErrorCode.BUDGET_INSUFFICIENT:
    case CambusaOrdersErrorCode.PRODUCT_UNAVAILABLE:
    case CambusaOrdersErrorCode.QUANTITY_INSUFFICIENT:
    case CambusaOrdersErrorCode.TABLE_NOT_COMPATIBLE:
    case CambusaOrdersErrorCode.TABLE_NOT_ASSOCIATED:
    case CambusaOrdersErrorCode.ORDER_ALREADY_CONSUMING:
      return 409;

    case CambusaOrdersErrorCode.INTERNAL_ERROR:
    case CambusaOrdersErrorCode.DATABASE_ERROR:
    case CambusaOrdersErrorCode.DEPENDENCY_UNAVAILABLE:
    case "INTERNAL":
      return 500;

    case RESERVATION_EXPECTED_UPDATED_AT_REQUIRED_CODE:
    case LIVE_TABLE_EXPECTED_UPDATED_AT_REQUIRED_CODE:
    case CambusaOrdersErrorCode.BAD_REQUEST:
    case CambusaOrdersErrorCode.INVALID_PAYLOAD:
    case CambusaOrdersErrorCode.REQUIRED_FIELD_MISSING:
    case CambusaOrdersErrorCode.INVALID_FORMAT:
    case CambusaOrdersErrorCode.VALUE_OUT_OF_RANGE:
    case CambusaOrdersErrorCode.STATE_NOT_ALLOWED:
    case CambusaOrdersErrorCode.ORDER_LINES_EMPTY:
    case CambusaOrdersErrorCode.INVALID_JSON_BODY:
    case RESERVATION_STATUS_TRANSITION_INVALID_CODE:
    case CambusaOrdersErrorCode.INVALID_STATE_TRANSITION:
      return 400;

    default:
      /** Codice non mappato: non trattare come errore client (evita typo/bug → 400). */
      return 500;
  }
}
