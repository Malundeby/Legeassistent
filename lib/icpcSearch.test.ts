import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildIndex, editDistance, fold, icpcKind, KIND_TAG, search, wordMatch, type IcpcData } from "./icpcSearch";

const data = JSON.parse(readFileSync(new URL("../public/icpc2.json", import.meta.url), "utf8")) as IcpcData;
const index = buildIndex(data);
const top = (q: string, n = 1) => search(index, q, n).map((h) => h.code.c);

describe("ICPC-2 search", () => {
  it("has the code register", () => {
    expect(data.codes.length).toBeGreaterThan(1300);
    expect(data.codes.find((c) => c.c === "R74")?.icd?.[0]).toBe("J06.9");
  });

  it("folds Norwegian letters and measures typos", () => {
    expect(fold("Hælspore Øre Å")).toBe("haelspore oere aa");
    expect(editDistance("diabetis", "diabetes")).toBe(1);
    expect(editDistance("hodepnie", "hodepine")).toBe(1);
    expect(wordMatch("hode", "hodepine")).toBe(0.9);
    expect(wordMatch("abc", "xyz")).toBe(0);
  });

  it("finds codes by code", () => {
    expect(top("R74")).toEqual(["R74"]);
    expect(top("r 7", 3)).toEqual(["R71", "R72", "R73"]);
  });

  it("finds common diagnoses by words, synonyms and inclusions", () => {
    expect(top("forkjølelse")).toEqual(["R74"]);
    expect(top("migrene")).toEqual(["N89"]);
    expect(top("diabetes type 2")).toEqual(["T90"]);
    expect(top("kols")).toEqual(["R95"]);
    expect(top("uvi")).toEqual(["U71"]);
    expect(top("svie ved vannlating")).toEqual(["U01"]);
    expect(top("depresjon")).toEqual(["P76"]);
    expect(top("lumbago")).toEqual(["L84"]);
    expect(top("tennisalbue")).toEqual(["L93"]);
    expect(top("ørebetennelse", 3)).toEqual(["H71", "H72", "H74"]);
  });

  it("tolerates typos, missing words and compounds", () => {
    expect(top("diabetis")).toEqual(["T90"]);
    expect(top("hodepnie", 2)).toContain("N01");
    expect(top("migrne")).toEqual(["N89"]);
    expect(top("brennende vannlating")).toEqual(["U01"]);
    expect(top("hælspore")).toEqual(["L87"]);
    expect(top("søvnproblemer")).toEqual(["P06"]);
    expect(top("orebetennelse", 3)).toContain("H71");
  });

  it("says which term matched", () => {
    expect(search(index, "benspore", 1)[0].via).toBe("Benspore INA");
    expect(search(index, "depresjon", 1)[0].via).toBe("Depresjon INA");
    expect(search(index, "migrene", 1)[0].via).toBeUndefined();
  });

  it("labels codes by their number", () => {
    expect(KIND_TAG[icpcKind("L01")]).toBe("Symptomdiagnose");
    expect(KIND_TAG[icpcKind("L29")]).toBe("Symptomdiagnose");
    expect(KIND_TAG[icpcKind("L30")]).toBe("Prosesskode");
    expect(KIND_TAG[icpcKind("L67")]).toBe("Prosesskode");
    expect(KIND_TAG[icpcKind("L70")]).toBe("Sykdomsdiagnose");
    expect(KIND_TAG[icpcKind("L83")]).toBe("Sykdomsdiagnose");
    for (const c of data.codes) expect(icpcKind(c.c)).toBe(c.k);
  });
});
