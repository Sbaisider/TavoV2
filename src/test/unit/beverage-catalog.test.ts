import { describe, it, expect } from "vitest";
import { inferBeverageCategory } from "@/lib/beverage-catalog";

describe("inferBeverageCategory — categoria automatica da nome bolla", () => {
  it("riconosce i prodotti della bolla reale", () => {
    expect(inferBeverageCategory("ERISTOFF LT.1")).toBe("Vodka");
    expect(inferBeverageCategory("VODKA GREY GOOSE CL.70")).toBe("Vodka");
    expect(inferBeverageCategory("RED BULL ENERGY DRINK CL.25 X 24 LATTINA")).toBe(
      "Energy drink"
    );
    expect(inferBeverageCategory("MIXER SWEET & SOUR CL.100")).toBe("Mixer");
  });

  it("distillati per marchio e per tipo", () => {
    expect(inferBeverageCategory("Gin Tanqueray London Dry")).toBe("Gin");
    expect(inferBeverageCategory("Bacardi Carta Blanca")).toBe("Rum");
    expect(inferBeverageCategory("JACK DANIEL'S N.7")).toBe("Whisky");
    expect(inferBeverageCategory("Jose Cuervo Especial")).toBe("Tequila");
    expect(inferBeverageCategory("Grappa Nonino")).toBe("Grappa");
  });

  it("vini, bollicine e birre", () => {
    expect(inferBeverageCategory("Prosecco Valdobbiadene DOCG")).toBe("Spumante");
    expect(inferBeverageCategory("Chianti Classico DOCG")).toBe("Vino");
    expect(inferBeverageCategory("Peroni Nastro Azzurro 33CL")).toBe("Birra");
  });

  it("amari, aperitivi, vermouth non si confondono", () => {
    expect(inferBeverageCategory("Amaro Montenegro")).toBe("Amari");
    expect(inferBeverageCategory("Aperol 1L")).toBe("Aperitivi");
    expect(inferBeverageCategory("Martini Bianco")).toBe("Vermouth");
  });

  it("analcolici", () => {
    expect(inferBeverageCategory("Coca Cola Zero 33CL")).toBe("Bibite");
    expect(inferBeverageCategory("Acqua Panna 75CL")).toBe("Acqua");
    expect(inferBeverageCategory("Schweppes Tonica")).toBe("Mixer");
    expect(inferBeverageCategory("Succo Yoga Pesca")).toBe("Succhi");
  });

  it("'gin' non scatta su 'ginger', 'rum' non su 'rumore'", () => {
    expect(inferBeverageCategory("Ginger Beer Premium")).toBe("Mixer");
    expect(inferBeverageCategory("Pastiglie Rumore")).toBeNull();
  });

  it("nome senza bevanda nota → null", () => {
    expect(inferBeverageCategory("Tovaglioli di carta")).toBeNull();
  });
});
