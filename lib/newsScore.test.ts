import { describe, expect, it } from "vitest";
import { agePoints, rankNews, scoreItem, SUGGEST_AT, titleKey } from "./newsScore";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const item = (title: string, feedId = "bmj", extra: { summary?: string; date?: string } = {}) => ({
  title,
  link: `https://ex.no/${encodeURIComponent(title)}`,
  source: feedId,
  feedId,
  date: extra.date ?? "2026-11-28T12:00:00Z",
  summary: extra.summary
});

describe("newsScore", () => {
  it("suggests practice news from Norwegian authorities", () => {
    const s = scoreItem(item("Ny nasjonal faglig retningslinje for diabetes i allmennpraksis", "hdir"), NOW);
    expect(s.score).toBeGreaterThanOrEqual(SUGGEST_AT + 20);
    expect(s.category).toBe("Allmennpraksis");
    expect(s.reasons).toContain("Retningslinje");
    expect(s.reasons).toContain("Vanlig i praksis: diabetes");
  });

  it("suggests drug safety news", () => {
    const s = scoreItem(item("Meeting highlights from the Pharmacovigilance Risk Assessment Committee (PRAC)", "ema"), NOW);
    expect(s.score).toBeGreaterThanOrEqual(SUGGEST_AT);
    expect(s.category).toBe("Legemiddelsikkerhet");
  });

  it("puts obituaries, letters and early research at the bottom", () => {
    expect(scoreItem(item("Erik Schrumpf", "tidsskriftet", { summary: "Artikkeltype Minneord" }), NOW).score).toBe(0);
    expect(scoreItem(item("Review of Low Back Pain—Reply", "jama"), NOW).score).toBeLessThan(20);
    expect(scoreItem(item("Gene therapy in mice with diabetes", "nejm"), NOW).score).toBeLessThan(SUGGEST_AT);
    expect(scoreItem(item("Timing of PCI in Patients Undergoing Transcatheter Aortic-Valve Implantation", "nejm"), NOW).score).toBeLessThan(30);
  });

  it("counts a word in the summary less than in the title", () => {
    const inTitle = scoreItem(item("Vaksine mot influensa"), NOW).score;
    const inSummary = scoreItem(item("Nytt i vinter", "bmj", { summary: "Vaksine mot influensa" }), NOW).score;
    expect(inTitle).toBeGreaterThan(inSummary);
    expect(inSummary).toBeGreaterThan(scoreItem(item("Nytt i vinter"), NOW).score);
  });

  it("lowers old items", () => {
    expect(agePoints("2026-11-28T12:00:00Z", NOW)).toBe(0);
    expect(agePoints("2026-11-15T12:00:00Z", NOW)).toBeLessThan(-5);
    expect(agePoints("2025-01-01T00:00:00Z", NOW)).toBe(-20);
    expect(agePoints(undefined, NOW)).toBe(-5);
  });

  it("ranks best first and drops duplicates", () => {
    const a = item("Influensa øker – ta vaksinen nå", "fhi");
    const b = { ...item("Influensa øker: ta vaksinen nå", "sykepleien"), link: "https://sykepleien.no/x" };
    const c = item("FHI fikk førsteplass i omdømme", "fhi");
    const r = rankNews([c, b, a, a], NOW);
    expect(r.map((x) => x.feedId)).toEqual(["fhi", "fhi"]);
    expect(r[0].title).toBe(a.title);
    expect(titleKey("[Articles] Foo — Bar")).toBe("foo bar");
  });
});
