import { describe, expect, it } from "vitest";
import { TAKSTER } from "./takstkartotek";
import {
  TAKST_BY_CODE,
  amounts,
  codesFor,
  combination,
  conflictPairs,
  kr,
  repetition,
  searchTakster,
  shortcutsFor,
  total
} from "./takstoppslag";

const takst = (code: string) => TAKST_BY_CODE.get(code)!;
const codes = (q: string, preferred?: Set<string>) => searchTakster(q, preferred).map((t) => t.code);

describe("søk", () => {
  it("setter eksakt kode først og finner takster utenfor valgt filter", () => {
    expect(codes("2ak", codesFor("fastlege", "dag"))[0]).toBe("2ak");
    expect(codes("7")[0]).toBe("7");
    expect(codes("l1")[0]).toBe("L1");
  });
  it("finner hverdagsord, ordlyd og flere ord i fri rekkefølge", () => {
    expect(codes("blodprøve")[0]).toBe("701a");
    expect(codes("gravid")).toContain("217a");
    expect(codes("crp")[0]).toBe("705k");
    expect(codes("abscess")).toContain("105");
    expect(codes("kveld konsultasjon")).toContain("2ak");
  });
  it("gir akkurat kodene når flere koder skrives", () => {
    expect(codes("2ad, 2DD 701a")).toEqual(["2ad", "2dd", "701a"]);
  });
  it("gir tom liste uten treff", () => {
    expect(codes("xyzxyz")).toEqual([]);
    expect(codes("  ")).toEqual([]);
  });
});

describe("kombinasjoner", () => {
  it("leser alle listene i tariffen", () => {
    for (const t of TAKSTER) {
      const c = combination(t);
      if (c.kind === "list" || c.kind === "only") {
        expect(c.codes.length, t.code).toBeGreaterThan(0);
        for (const code of c.codes) expect(code, t.code).toMatch(/^[A-Za-z]*\d*[a-z]*\d*$/);
      }
    }
    expect(combination(takst("1bd")).kind).toBe("only");
    expect(combination(takst("Npe1")).kind).toBe("all");
    expect(combination(takst("2p")).kind).toBe("none");
  });
  it("finner ugyldige par uansett hvilken av takstene som nevner den andre", () => {
    expect(conflictPairs(["2ad", "2dd", "2cd", "701a"])).toEqual([]);
    expect(conflictPairs(["2ad", "2ak"])).toEqual([["2ad", "2ak"]]);
    expect(conflictPairs(["701a", "1bd"])).toEqual([["701a", "1bd"]]);
    expect(conflictPairs(["1bd", "L1"])).toEqual([]);
  });
});

describe("beløp og repetisjon", () => {
  it("summerer med repetisjon og redusert sats", () => {
    expect(total([{ code: "2ad", count: 1 }, { code: "2cd", count: 2 }])).toEqual({ honorar: 458, refusjon: 279, egenandel: 179 });
    expect(total([{ code: "105", count: 2 }]).honorar).toBe(433.5);
  });
  it("viser programvaksiner som egenbetaling, ikke honorar", () => {
    expect(amounts(takst("Pvc"))).toEqual({ honorar: null, refusjon: 139, egenandel: 110 });
  });
  it("oversetter repetisjonsregler", () => {
    expect(repetition(takst("2ad")).max).toBe(1);
    expect(repetition(takst("2cd")).max).toBe(Infinity);
    expect(repetition(takst("100"))).toMatchObject({ max: 9, text: "Rep. maks 8" });
    for (const t of TAKSTER) if (t.rep !== null) expect(repetition(t).text, t.code).toMatch(/rep\./i);
  });
  it("viser øre bare når det trengs", () => {
    expect(kr(5.3)).toBe("5,30");
    expect(kr(194)).toBe("194");
    expect(kr(null)).toBe("–");
  });
  it("har honorar lik refusjon pluss egenandel", () => {
    for (const t of TAKSTER) if (t.h !== null && t.r !== null && t.e !== null) expect(t.r + t.e, t.code).toBe(t.h);
  });
});

it("hurtigvalgene finnes i tariffen", () => {
  for (const s of ["fastlege", "legevakt"] as const)
    for (const time of ["dag", "kveld"] as const)
      for (const code of shortcutsFor(s, time)) expect(TAKST_BY_CODE.has(code), code).toBe(true);
});
