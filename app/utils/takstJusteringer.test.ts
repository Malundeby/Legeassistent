import { describe, expect, it } from "vitest";
import { gjeldendeTakst, JUSTERINGER, kommendeEndring, norskDato } from "./takstJusteringer";
import { TAKSTER } from "./takstkartotek";

const t = (code: string) => TAKSTER.find((x) => x.code === code)!;

describe("takster med dato", () => {
  it("bytter 2ad, 2cd og 2cdd 1. januar 2027", () => {
    expect(gjeldendeTakst(t("2cd"), "2026-12-31").h).toBe(132);
    expect(gjeldendeTakst(t("2cd"), "2027-01-01").h).toBe(148);
    expect(gjeldendeTakst(t("2cdd"), "2027-01-01").h).toBe(8);
    expect(gjeldendeTakst(t("2ad"), "2027-01-01")).toMatchObject({ h: 202, r: 23, e: 179 });
    expect(gjeldendeTakst(t("1ad"), "2027-01-01")).toBe(t("1ad"));
  });
  it("følger norsk midnatt", () => {
    expect(norskDato(new Date("2026-12-31T22:59:00Z"))).toBe("2026-12-31");
    expect(norskDato(new Date("2026-12-31T23:00:00Z"))).toBe("2027-01-01");
  });
  it("varsler endringen fram til den gjelder", () => {
    expect(kommendeEndring("2cd", "2026-12-23")).toMatchObject({ fra: "2027-01-01", h: 148 });
    expect(kommendeEndring("2cd", "2027-01-01")).toBeNull();
  });
  it("har beløp som går opp og koder som finnes", () => {
    for (const j of JUSTERINGER) for (const [code, b] of Object.entries(j.belop)) {
      expect(t(code), code).toBeTruthy();
      expect(b.h, code).toBe(b.r + b.e);
    }
  });
});
