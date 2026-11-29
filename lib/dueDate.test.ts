import { describe, expect, it } from "vitest";
import { daysUntil, dueInfo, isDueDate, sortByDue } from "./dueDate";
import { cleanBoard } from "./linkBoard";

const today = new Date(2026, 10, 29, 15, 0); // søndag 29. november 2026

describe("deadlines", () => {
  it("validates dates", () => {
    expect(isDueDate("2026-12-04")).toBe(true);
    expect(isDueDate("2026-02-30")).toBe(false);
    expect(isDueDate("4.12.2026")).toBe(false);
  });

  it("describes how close a deadline is", () => {
    expect(daysUntil("2026-11-28", today)).toBe(-1);
    expect(dueInfo("2026-11-28", today)).toMatchObject({ label: "i går", level: "over" });
    expect(dueInfo("2026-11-25", today)).toMatchObject({ label: "4 d over", level: "over" });
    expect(dueInfo("2026-11-29", today)).toMatchObject({ label: "i dag", level: "idag" });
    expect(dueInfo("2026-11-30", today)).toMatchObject({ label: "i morgen", level: "snart" });
    expect(dueInfo("2026-12-03", today).level).toBe("snart");
    expect(dueInfo("2026-12-24", today).level).toBe("senere");
    expect(dueInfo("2027-01-05", today).label).toMatch(/27/);
  });

  it("sorts open items by deadline, then the rest, then done", () => {
    const items = [
      { id: "a", done: false },
      { id: "b", done: true, due: "2026-11-01" },
      { id: "c", done: false, due: "2026-12-10" },
      { id: "d", done: false, due: "2026-11-30" },
      { id: "e", done: false }
    ];
    expect(sortByDue(items).map((i) => i.id)).toEqual(["d", "c", "a", "e", "b"]);
  });

  it("keeps valid deadlines when the board is cleaned", () => {
    const b = cleanBoard({
      v: 2,
      columns: 3,
      widgets: [{ id: "w", kind: "todo", column: 0, tabs: [{ id: "t", items: [{ id: "1", text: "Ring", done: false, due: "2026-12-01" }, { id: "2", text: "X", done: false, due: "i morgen" }] }] }]
    })!;
    expect(b.widgets[0].tabs[0].items).toEqual([
      { id: "1", text: "Ring", done: false, due: "2026-12-01" },
      { id: "2", text: "X", done: false }
    ]);
  });
});
