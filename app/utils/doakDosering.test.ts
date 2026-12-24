import { describe, expect, it } from "vitest";
import { cockcroftGault, doakDosering } from "./doakDosering";
import { calculateToolHubCalcResult, calcInputError, missingFields } from "./toolHubCalcEngine";
import { calculatorRegistry } from "./toolRegistry";

const nei = { alder80: "Nei", vekt60: "Nei", kreatinin133: "Nei", verapamil: "Nei", interaksjon: "Nei" };
const A = "Apixaban (Eliquis)", D = "Dabigatran (Pradaxa)", E = "Edoxaban (Lixiana)", R = "Rivaroxaban (Xarelto)";
const dose = (preparat: string, crcl: unknown, mer = {}) => doakDosering({ ...nei, preparat, crcl, ...mer })?.dose ?? null;

describe("DOAK ved atrieflimmer", () => {
  it.each([A, D, E, R])("%s gir aldri dose uten gyldig CrCl", (p) => {
    for (const v of [undefined, null, "", "abc", ">50", "30-50", 0, -5, 9000]) expect(dose(p, v)).toBeNull();
    for (const v of [1, 10, 14]) expect(doakDosering({ ...nei, preparat: p, crcl: v })?.nivaa).toBe("ikke");
  });
  it("krever kjent preparat og utfylte valg", () => {
    expect(dose("eliquis", 60)).toBeNull();
    expect(dose(A, 60, { vekt60: undefined })).toBeNull();
    for (const p of [A, D, E, R]) expect(dose(p, 60, { interaksjon: undefined })).toBeNull();
  });
  it.each([
    [D, 25, {}, /^Kontraindisert/], [D, 29, {}, /^Kontraindisert/], [D, 30, {}, /^150 mg x 2 \(vurder/], [D, 50, {}, /^150 mg x 2 \(vurder/],
    [D, 51, {}, /^150 mg x 2$/], [D, 60, { alder80: "Ja" }, /110 mg x 2$/], [D, 60, { verapamil: "Ja" }, /110 mg x 2$/],
    [D, 90, { interaksjon: "Ja" }, /^Kontraindisert/],
    [A, 15, {}, /2,5 mg x 2/], [A, 29, {}, /2,5 mg x 2/], [A, 30, {}, /^5 mg x 2$/], [A, 60, { alder80: "Ja" }, /^5 mg x 2$/],
    [A, 60, { alder80: "Ja", vekt60: "Ja" }, /2,5 mg x 2/], [A, 60, { vekt60: "Ja", kreatinin133: "Ja" }, /2,5 mg x 2/], [A, 60, { interaksjon: "Ja" }, /^Ikke anbefalt/],
    [E, 15, {}, /30 mg x 1/], [E, 50, {}, /30 mg x 1/], [E, 51, {}, /^60 mg x 1$/], [E, 80, { vekt60: "Ja" }, /30 mg x 1/], [E, 80, { interaksjon: "Ja" }, /30 mg x 1/],
    [R, 15, {}, /15 mg x 1/], [R, "49,9", {}, /15 mg x 1/], [R, 50, {}, /^20 mg x 1/], [R, 80, { interaksjon: "Ja" }, /^Ikke anbefalt/]
  ] as const)("%s ved CrCl %s %o", (p, crcl, mer, fasit) => expect(dose(p, crcl, mer)).toMatch(fasit));
});

describe("skjemaene", () => {
  const calc = (id: string) => calculatorRegistry.find((c) => c.id === id)!;
  const run = (id: string, i: Record<string, string | number>) => calculateToolHubCalcResult(calc(id), i);
  const pasient = { age: "70", weight: "80", sex: "Mann", creatinine: "80" };
  const doakNei = Object.fromEntries(calc("doak-dosing").fields.filter((f) => f.showFor).map((f) => [f.id, "Nei"]));
  const doak = (p: string, mer = {}) => run("doak-dosing", { ...doakNei, ...pasient, "doak-type": p, ...mer });

  it("regner Cockcroft-Gault", () => {
    expect(cockcroftGault(70, 80, "Mann", 80)).toBe(86.1); // 1,23 × 70 × 80 / 80
    expect(cockcroftGault(85, 55, "Kvinne", 140)).toBe(22.6); // 1,23 × 55 × 55 × 0,85 / 140
  });
  it("DOAK: ingen dose før alt som gjelder preparatet er fylt ut", () => {
    for (const p of [A, D, E, R]) {
      expect(doak(p)).not.toBeNull();
      for (const id of Object.keys(pasient)) expect(doak(p, { [id]: "" })).toBeNull();
      expect(doak(p, { [`int-${p.split(" ")[0].toLowerCase()}`]: undefined })).toBeNull();
    }
    expect(doak(D, { verapamil: undefined })).toBeNull();
    expect(doak(D, { age: "8" })).toBeNull();
  });
  it("DOAK: finner dosekriteriene selv", () => {
    expect(doak(A, { age: "80", weight: "60" })?.value).toBe("Reduser dose: 2,5 mg x 2");
    expect(doak(A, { age: "79", weight: "60" })?.value).toBe("5 mg x 2");
    expect(doak(A, { creatinine: "133", weight: "60", age: "50" })?.value).toBe("Reduser dose: 2,5 mg x 2");
    expect(doak(D, { age: "80" })?.value).toBe("Reduser dose: 110 mg x 2");
    expect(doak(D, { age: "85", weight: "55", sex: "Kvinne", creatinine: "140" })?.text).toContain("Kontraindisert ved CrCl under 30. CrCl 22,6 ml/min");
    expect(doak(E, { weight: "60" })?.value).toBe("Reduser dose: 30 mg x 1");
    expect(doak(R, { creatinine: "140" })?.value).toMatch(/^Reduser dose: 15 mg/); // CrCl 49,2
  });
  it("viser ingen skår før alle spørsmål er besvart", () => {
    for (const c of calculatorRegistry) expect([c.id, run(c.id, {})]).toEqual([c.id, null]);
    const nei = Object.fromEntries(calc("chadsvasc").fields.map((f) => [f.id, "Nei"]));
    expect(run("chadsvasc", nei)?.score).toBe(0);
    expect(run("chadsvasc", { ...nei, stroke: "" })).toBeNull();
    expect(missingFields(calc("chadsvasc"), { ...nei, stroke: "" }).map((f) => f.id)).toEqual(["stroke"]);
    expect(missingFields(calc("anemia-assessment"), {}).map((f) => f.id)).toEqual(["gender", "hb", "mcv"]);
    expect(run("psa-age-adjusted", { age: "66", "psa-value": "5" })).toBeNull();
  });
  it("anemi: krever kjønn, fanger g/L og lav ferritin ved alle MCV", () => {
    expect(run("anemia-assessment", { hb: 12.5, mcv: 85 })).toBeNull();
    expect(run("anemia-assessment", { gender: "Mann", hb: 110, mcv: 85 })).toBeNull();
    expect(calcInputError(calc("anemia-assessment"), { hb: 110 })).toContain("del på 10");
    for (const mcv of [70, 85, 105]) expect(run("anemia-assessment", { gender: "Mann", hb: 11, mcv, ferritin: 8 })?.detailedText).toContain("tyder på jernmangel");
    expect(run("anemia-assessment", { gender: "Kvinne", hb: 13, mcv: 85, ferritin: 8 })?.value).toBe("Ingen anemi, men lav ferritin");
    expect(run("anemia-assessment", { gender: "Kvinne", hb: 13, mcv: 85 })?.value).toBe("Ingen anemi");
  });
  it("BMI: avviser meter og godtar komma", () => {
    expect(run("bmi", { height: "1.80", weight: "80" })).toBeNull();
    expect(calcInputError(calc("bmi"), { height: "1.80" })).toContain("centimeter");
    expect(run("bmi", { height: "180", weight: "80,5" })?.value).toBe("24.8");
  });
  it("har grenser på alle tallfelt", () => {
    for (const c of calculatorRegistry) for (const f of c.fields) if (f.type === "number") expect([c.id, f.id, f.min! < f.max!]).toEqual([c.id, f.id, true]);
  });
});
