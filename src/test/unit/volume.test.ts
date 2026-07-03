import { describe, it, expect } from "vitest";
import { parseVolumeMl, volumeLabelFromMl } from "@/lib/volume";

describe("volumeLabelFromMl — formato Litri italiano", () => {
  it("litri interi senza decimali inutili", () => {
    expect(volumeLabelFromMl(1000)).toBe("1 L");
    expect(volumeLabelFromMl(1500)).toBe("1,5 L");
  });

  it("frazioni di litro con virgola italiana", () => {
    expect(volumeLabelFromMl(700)).toBe("0,7 L"); // CL.70
    expect(volumeLabelFromMl(250)).toBe("0,25 L"); // CL.25
    expect(volumeLabelFromMl(330)).toBe("0,33 L"); // 33CL
    expect(volumeLabelFromMl(750)).toBe("0,75 L"); // 750ML
  });

  it("null/zero → stringa vuota", () => {
    expect(volumeLabelFromMl(null)).toBe("");
    expect(volumeLabelFromMl(undefined)).toBe("");
    expect(volumeLabelFromMl(0)).toBe("");
  });
});

describe("round-trip OCR: rawName → ml → label", () => {
  const cases: Array<[string, number, string]> = [
    ["ERISTOFF LT.1", 1000, "1 L"],
    ["VODKA GREY GOOSE CL.70", 700, "0,7 L"],
    ["RED BULL ENERGY DRINK CL.25 X 24 LATTINA", 250, "0,25 L"],
    ["MIXER SWEET & SOUR CL.100", 1000, "1 L"],
  ];
  it.each(cases)("%s → %i ml → %s", (raw, ml, label) => {
    expect(parseVolumeMl(raw)).toBe(ml);
    expect(volumeLabelFromMl(ml)).toBe(label);
  });
});
