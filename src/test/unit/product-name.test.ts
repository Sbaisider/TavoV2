import { describe, it, expect } from "vitest";
import { cleanOcrProductName } from "@/lib/product-name";

describe("cleanOcrProductName — toglie litraggio/pezzi/formato dal nome", () => {
  it("toglie il volume dal nome", () => {
    expect(cleanOcrProductName("ERISTOFF LT.1")).toBe("ERISTOFF");
    expect(cleanOcrProductName("VODKA GREY GOOSE CL.70")).toBe("VODKA GREY GOOSE");
    expect(cleanOcrProductName("MIXER SWEET & SOUR CL.100")).toBe("MIXER SWEET & SOUR");
    expect(cleanOcrProductName("VODKA 0,7L")).toBe("VODKA");
    expect(cleanOcrProductName("BIRRA 33CL")).toBe("BIRRA");
  });

  it("toglie pezzi/cartone e parole di formato", () => {
    expect(cleanOcrProductName("RED BULL ENERGY DRINK CL.25 X 24 LATTINA")).toBe(
      "RED BULL ENERGY DRINK"
    );
    expect(cleanOcrProductName("COCA COLA 33CL X 24 LATTINE")).toBe("COCA COLA");
  });

  it("non svuota nomi senza rumore", () => {
    expect(cleanOcrProductName("JACK DANIEL'S")).toBe("JACK DANIEL'S");
  });

  it("fallback al raw se la pulizia svuota tutto", () => {
    expect(cleanOcrProductName("CL.70")).toBe("CL.70");
  });
});
