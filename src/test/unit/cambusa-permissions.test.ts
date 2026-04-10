import { describe, it, expect } from "vitest";
import { CambusaOperation, canPerformCambusaOperation } from "@/lib/cambusa/permissions";
import { CambusaOrdersErrorCode } from "@/lib/cambusa/error-codes";

const uid = "user-1";

describe("Fase 0 — matrice permessi (casi critici)", () => {
  it("staff modifica BOZZA solo con lock attivo", () => {
    const ok = canPerformCambusaOperation(CambusaOperation.MODIFY_BOZZA, {
      membershipRole: "staff",
      sessionUserId: uid,
      orderPhase: "BOZZA",
      holdsDraftLock: true,
    });
    expect(ok).toEqual({ allowed: true });

    const denied = canPerformCambusaOperation(CambusaOperation.MODIFY_BOZZA, {
      membershipRole: "staff",
      sessionUserId: uid,
      orderPhase: "BOZZA",
      holdsDraftLock: false,
    });
    expect(denied.allowed).toBe(false);
    if (!denied.allowed) {
      expect(denied.code).toBe(CambusaOrdersErrorCode.DRAFT_LOCK_HELD_BY_OTHER);
    }
  });

  it("cambusa può modificare ordine inviato; staff no", () => {
    const cambusaOk = canPerformCambusaOperation(CambusaOperation.MODIFY_SENT_ORDER, {
      membershipRole: "cambusa",
      sessionUserId: uid,
      orderPhase: "INVIATO",
    });
    expect(cambusaOk).toEqual({ allowed: true });

    const staffDeny = canPerformCambusaOperation(CambusaOperation.MODIFY_SENT_ORDER, {
      membershipRole: "staff",
      sessionUserId: uid,
      orderPhase: "INVIATO",
    });
    expect(staffDeny.allowed).toBe(false);
  });

  it("lista ordini serata: cambusa sì, staff no", () => {
    expect(
      canPerformCambusaOperation(CambusaOperation.LIST_ORDERS_EVENT, {
        membershipRole: "cambusa",
        sessionUserId: uid,
      })
    ).toEqual({ allowed: true });

    expect(
      canPerformCambusaOperation(CambusaOperation.LIST_ORDERS_EVENT, {
        membershipRole: "staff",
        sessionUserId: uid,
      }).allowed
    ).toBe(false);
  });

  it("cameriere annulla inviato solo se creatore; altri utenti no", () => {
    const own = canPerformCambusaOperation(CambusaOperation.CANCEL_SENT_ORDER, {
      membershipRole: "staff",
      sessionUserId: uid,
      orderPhase: "INVIATO",
      orderCreatedByUserId: uid,
    });
    expect(own).toEqual({ allowed: true });

    const other = canPerformCambusaOperation(CambusaOperation.CANCEL_SENT_ORDER, {
      membershipRole: "staff",
      sessionUserId: uid,
      orderPhase: "INVIATO",
      orderCreatedByUserId: "other",
    });
    expect(other.allowed).toBe(false);
  });

  it("MANAGE_TABLE_RESERVATIONS = owner/manager (come RESERVATION_CREATE_ROLES)", () => {
    expect(
      canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
        membershipRole: "owner",
        sessionUserId: uid,
      })
    ).toEqual({ allowed: true });
    expect(
      canPerformCambusaOperation(CambusaOperation.MANAGE_TABLE_RESERVATIONS, {
        membershipRole: "admin",
        sessionUserId: uid,
      }).allowed
    ).toBe(false);
  });
});
