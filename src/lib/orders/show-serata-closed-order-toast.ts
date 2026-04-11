import { showClubToast } from "@/lib/club-toast";
import { ORDER_REQUIRES_OPEN_SERATA_MESSAGE } from "@/lib/orders/order-draft-domain";

/** Toast avviso: serata non aperta, creazione ordine bloccata (3s, alto centro). */
export function showSerataClosedOrderToast(): void {
  showClubToast(ORDER_REQUIRES_OPEN_SERATA_MESSAGE, {
    durationMs: 3000,
    variant: "warning",
    placement: "top-center",
  });
}
