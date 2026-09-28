/**
 * TS-2.1 — Policy di sensibilità (G-07) e anonimizzatore v0.
 */
import { describe, it, expect } from "vitest";
import {
  anonymizeTextForExternalProvider,
  checkSensitivityAllowsProvider,
} from "@/modules/core/ai/policy";
import type { TenantAiPolicy } from "@/modules/core/ai/ports";

const policy = (allow: boolean): TenantAiPolicy => ({
  aiEnabled: true,
  allowExternalConfidential: allow,
  monthlyBudgetCents: null,
  budgetMode: "hard",
});

describe("checkSensitivityAllowsProvider (G-07)", () => {
  it("provider interno: sempre ammesso, anche per restricted", () => {
    for (const sensitivity of ["public", "confidential", "restricted"] as const) {
      expect(
        checkSensitivityAllowsProvider({ sensitivity, providerExternal: false, policy: policy(false) })
      ).toEqual({ allowed: true });
    }
  });

  it("restricted verso esterno: mai, nemmeno col consenso (fail-closed)", () => {
    expect(
      checkSensitivityAllowsProvider({ sensitivity: "restricted", providerExternal: true, policy: policy(true) })
    ).toMatchObject({ allowed: false, code: "PROVIDER_UNAVAILABLE" });
  });

  it("confidential verso esterno: solo con allow_external_confidential", () => {
    expect(
      checkSensitivityAllowsProvider({ sensitivity: "confidential", providerExternal: true, policy: policy(false) })
    ).toMatchObject({ allowed: false, code: "AI_CONSENT_REQUIRED" });
    expect(
      checkSensitivityAllowsProvider({ sensitivity: "confidential", providerExternal: true, policy: policy(true) })
    ).toEqual({ allowed: true });
  });

  it("public verso esterno: ammesso", () => {
    expect(
      checkSensitivityAllowsProvider({ sensitivity: "public", providerExternal: true, policy: policy(false) })
    ).toEqual({ allowed: true });
  });
});

describe("anonymizeTextForExternalProvider (v0 regex)", () => {
  it("maschera email, telefono, codice fiscale, P.IVA e IBAN", () => {
    const input =
      "Scrivi a mario.rossi@example.com o chiama +39 333 123 4567. " +
      "CF RSSMRA85T10A562S, P.IVA IT02718160423, IBAN IT48H0899524207000000052481.";
    const out = anonymizeTextForExternalProvider(input);
    expect(out).not.toMatch(/example\.com|333|RSSMRA|0271816|0899524/);
    expect(out).toContain("[EMAIL]");
    expect(out).toContain("[TEL]");
    expect(out).toContain("[CF]");
    expect(out).toContain("[PIVA]");
    expect(out).toContain("[IBAN]");
  });

  it("non tocca quantità, prezzi e date della bolla", () => {
    const input = "12 BT Grey Goose 70cl a 30,90 EUR, consegna 22/09/2026, ordine n. 2568";
    expect(anonymizeTextForExternalProvider(input)).toBe(input);
  });
});
