import { describe, it, expect } from "vitest";
import { parseVolumeMl, matchBollaLines } from "@/services/bolla-product-match.service";
import type { Product } from "@/db/schema";

describe("parseVolumeMl — formati bolla italiani", () => {
  it("unità-poi-numero (CL.NN / LT.N)", () => {
    expect(parseVolumeMl("ERISTOFF LT.1")).toBe(1000);
    expect(parseVolumeMl("VODKA GREY GOOSE CL.70")).toBe(700);
    expect(parseVolumeMl("RED BULL CL.25 X 24")).toBe(250);
    expect(parseVolumeMl("MIXER CL.100")).toBe(1000);
  });

  it("numero-poi-unità (NNcl / NL / NNNml)", () => {
    expect(parseVolumeMl("BIRRA 33CL")).toBe(330);
    expect(parseVolumeMl("ACQUA 75CL")).toBe(750);
    expect(parseVolumeMl("VODKA 0,7L")).toBe(700);
    expect(parseVolumeMl("SCIROPPO 750ML")).toBe(750);
    expect(parseVolumeMl("LATTE 1L")).toBe(1000);
  });

  it("null quando il volume non è indicato", () => {
    expect(parseVolumeMl("MIXER SWEET & SOUR")).toBeNull();
    expect(parseVolumeMl("PATATINE CLASSICHE")).toBeNull();
  });
});

function fakeProduct(id: string, name: string, volumeLabel: string | null): Product {
  return {
    id,
    tenantId: "t1",
    name,
    category: "bottiglie",
    defaultPriceCents: 0,
    description: null,
    volumeLabel,
    packSize: id === "p-redbull" ? 24 : null,
    notes: null,
    imageUrl: null,
    active: true,
    menuVisible: false,
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  } as Product;
}

describe("matchBollaLines — volume canonico + packSize", () => {
  const catalog: Product[] = [
    fakeProduct("p-grey", "Vodka Grey Goose", "0,7L"),
    fakeProduct("p-redbull", "Red Bull Energy Drink", "25cl"),
    fakeProduct("p-eristoff", "Eristoff", "1L"),
  ];

  it("CL.70 della bolla matcha 0,7L del catalogo (token volume canonico)", () => {
    const [res] = matchBollaLines(["VODKA GREY GOOSE CL.70"], catalog);
    expect(res.suggested?.productId).toBe("p-grey");
    // Il token v700 condiviso tiene lo score alto nonostante "CL.70" vs "0,7L".
    expect(res.suggested!.score).toBeGreaterThanOrEqual(65);
  });

  it("suggested porta productPackSize dal catalogo", () => {
    const [res] = matchBollaLines(["RED BULL ENERGY DRINK CL.25 X 24 LATTINA"], catalog);
    expect(res.suggested?.productId).toBe("p-redbull");
    expect(res.suggested?.productPackSize).toBe(24);
  });

  it("LT.1 matcha 1L", () => {
    const [res] = matchBollaLines(["ERISTOFF LT.1"], catalog);
    expect(res.suggested?.productId).toBe("p-eristoff");
  });
});
