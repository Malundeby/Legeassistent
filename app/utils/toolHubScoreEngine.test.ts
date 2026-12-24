import { describe, expect, it } from "vitest";
import { getScoreToolTier, unansweredCount } from "./toolHubScoreEngine";
import { scoringToolRegistry } from "./toolRegistry";

const tool = (id: string) => scoringToolRegistry.find((t) => t.id === id)!;

describe("skåringsskjemaer", () => {
  it("gir samme nivå i resultat og råd for hver skår", () => {
    // Nivåene i resultatet og i rådene skal skifte ved nøyaktig samme poengsum.
    for (const t of scoringToolRegistry.filter((x) => x.id !== "asrs")) {
      const max = t.questions.reduce((s, q) => s + Math.max(...q.options.map((o) => o.score)), 0);
      for (let s = 1; s <= max; s++) {
        const starts = t.thresholds.some((x) => x.minScore === s);
        const tierChanges = getScoreToolTier(t.id, s) !== getScoreToolTier(t.id, s - 1);
        expect([t.id, s, tierChanges]).toEqual([t.id, s, starts]);
      }
    }
  });
  it("følger Helsedirektoratets grenser for CIWA-Ar", () => {
    expect([9, 10, 15, 16].map((s) => getScoreToolTier("ciwa-ar", s))).toEqual(["minimal", "mild-mod", "mild-mod", "severe"]);
  });
  it("teller ubesvarte spørsmål, og bare del A i ASRS", () => {
    expect(unansweredCount("madrs", tool("madrs").questions, {})).toBe(10);
    const delA = Object.fromEntries(tool("asrs").questions.filter((q) => q.part === "a").map((q) => [q.id, { score: 0 }]));
    expect(unansweredCount("asrs", tool("asrs").questions, {})).toBe(6);
    expect(unansweredCount("asrs", tool("asrs").questions, delA)).toBe(0);
  });
});
