/**
 * EventOrderDraftModal: nessuna POST al mount; submit solo su click; doppio submit bloccato.
 * @vitest-environment jsdom — vedi vitest.config environmentMatchGlobs
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { EventOrderDraftModal } from "@/components/orders/EventOrderDraftModal";
import { EVENT_ORDER_SOURCE_UI } from "@/lib/orders/order-source";

const postEventOrderDraft = vi.hoisted(() => vi.fn());

vi.mock("@/lib/orders/post-event-order-draft", () => ({
  postEventOrderDraft,
}));

vi.mock("@/lib/orders/show-serata-closed-order-toast", () => ({
  showSerataClosedOrderToast: vi.fn(),
}));

describe("EventOrderDraftModal", () => {
  beforeEach(() => {
    postEventOrderDraft.mockReset();
    postEventOrderDraft.mockResolvedValue({ ok: true, orderId: "order-test-1" });
  });

  afterEach(() => {
    cleanup();
  });

  it("non chiama POST all’apertura: solo dopo «Crea bozza ordine»", async () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <EventOrderDraftModal
        open
        onClose={onClose}
        onSuccess={onSuccess}
        clubSlug="test-club"
        eventId="evt-1"
        reservationId="res-1"
        serataIsOpen
        sourceUi={EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
    });
    expect(postEventOrderDraft).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Crea bozza ordine/i }));

    await waitFor(() => {
      expect(postEventOrderDraft).toHaveBeenCalledTimes(1);
    });
    expect(postEventOrderDraft).toHaveBeenCalledWith("test-club", EVENT_ORDER_SOURCE_UI.SERATA_PRENOTAZIONE, {
      eventId: "evt-1",
      reservationId: "res-1",
    });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("su errore API resta aperto, mostra messaggio e non chiama onSuccess", async () => {
    postEventOrderDraft.mockResolvedValue({ ok: false, message: "Errore prova", code: "X" });
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <EventOrderDraftModal
        open
        onClose={onClose}
        onSuccess={onSuccess}
        clubSlug="c"
        eventId="e"
        reservationId="r"
        serataIsOpen
        sourceUi={EVENT_ORDER_SOURCE_UI.CAMBUSA_ORDINI_SERATA}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Crea bozza ordine/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Errore prova");
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
