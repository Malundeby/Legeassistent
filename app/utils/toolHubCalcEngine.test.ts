import { describe, expect, it } from "vitest";
import { calculateToolHubCalcResult, resolveOption } from "./toolHubCalcEngine";
import { calculatorRegistry } from "./toolRegistry";

const calc = (id: string) => calculatorRegistry.find((c) => c.id === id)!;
const allNei = (id: string) => Object.fromEntries(calc(id).fields.map((f) => [f.id, "Nei"]));

describe("resolveOption", () => {
  const age = ["<65", "65–69", "70–74", "75–79", "≥80"];
  it("keeps an exact option", () => expect(resolveOption(age, "70–74")).toBe("70–74"));
  it("maps a typed number to its band", () => {
    expect(resolveOption(age, "72")).toBe("70–74");
    expect(resolveOption(age, "64")).toBe("<65");
    expect(resolveOption(age, "80")).toBe("≥80");
    expect(resolveOption(["40-49", "50-59", "60-69", "70-79", "≥80"], "65")).toBe("60-69");
  });
  it("gives null for other free text", () => {
    expect(resolveOption(age, "sytti")).toBeNull();
    expect(resolveOption(age, "")).toBeNull();
  });
});

describe("calculateToolHubCalcResult", () => {
  it("does not count typed numbers as points (DOAC-score)", () => {
    const inputs = { ...allNei("doac-score"), age: "72", renal: ">60", antiplatelet: "Ingen" };
    expect(calculateToolHubCalcResult(calc("doac-score"), inputs)?.score).toBe(3);
    expect(calculateToolHubCalcResult(calc("doac-score"), { ...inputs, age: "gammel" })).toBeNull();
  });

  it("counts age only once in CHA₂DS₂-VA", () => {
    const inputs = { ...allNei("chadsvasc"), age75: "Ja", age65: "Ja" };
    expect(calculateToolHubCalcResult(calc("chadsvasc"), inputs)?.score).toBe(2);
  });

  it("calls HAS-BLED 1–2 moderate in the advice too", () => {
    const inputs = { ...allNei("hasbled"), elderly: "Ja" };
    expect(calculateToolHubCalcResult(calc("hasbled"), inputs)?.guideText).toMatch(/^Moderat/);
  });

  it("uses a typed age for PSA", () => {
    const r = calculateToolHubCalcResult(calc("psa-age-adjusted"), { age: "66", "psa-value": "5", "five-alpha-reductase": "Nei" });
    expect(r?.label).toContain("<4.5");
  });
});
