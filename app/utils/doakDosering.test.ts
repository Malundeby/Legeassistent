import { describe, expect, it } from "vitest";
import { doakDosering } from "./doakDosering";
import { calculateToolHubCalcResult, calcInputError } from "./toolHubCalcEngine";
import { calculatorRegistry } from "./toolRegistry";

const nei = { alder80: "Nei", vekt60: "Nei", kreatinin133: "Nei", verapamil: "Nei", interaksjon: "Nei" };
const A = "Apixaban (Eliquis)", D = "Dabigatran (Pradaxa)", E = "Edoxaban (Lixiana)", R = "Rivaroxaban (Xarelto)";
const dose = (preparat: string, crcl: unknown, mer = {}) => doakDosering({ ...nei, preparat, crcl, ...mer })?.dose ?? null;

describe("DOAK ved atrieflimmer", () => {
  it.each([A, D, E, R])("%s gir aldri dose uten gyldig CrCl", (p) => {
    for (const v of [undefined, null, "", "abc", ">50", "30-50", 0, -5, 900]) expect(dose(p, v)).toBeNull();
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
  const doakNei = Object.fromEntries(calc("doak-dosing").fields.filter((f) => f.showFor).map((f) => [f.id, "Nei"]));

  it("DOAK: ingen dose før CrCl er skrevet inn, og CrCl er med i journalteksten", () => {
    expect(run("doak-dosing", { ...doakNei, "doak-type": D })).toBeNull();
    expect(run("doak-dosing", { ...doakNei, "doak-type": D, crcl: "25" })?.text).toBe("Dabigatran (Pradaxa), atrieflimmer: Kontraindisert ved CrCl under 30. CrCl 25 ml/min.");
    for (const p of [A, D, E, R]) expect(run("doak-dosing", { ...doakNei, "doak-type": p, crcl: "80" })).not.toBeNull();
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
