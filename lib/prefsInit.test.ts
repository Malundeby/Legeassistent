// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { PREFS_INIT_SCRIPT, PREFS_KEY } from "./profile";

function run(prefs: object | null, date: Date) {
  vi.setSystemTime(date);
  localStorage.clear();
  if (prefs) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  delete document.documentElement.dataset.jul;
  new Function(PREFS_INIT_SCRIPT)();
  return document.documentElement.dataset.jul;
}

describe("PREFS_INIT_SCRIPT, juletema", () => {
  afterEach(() => vi.useRealTimers());
  it("turns the Christmas look on in the season unless turned off", () => {
    vi.useFakeTimers();
    expect(run(null, new Date(2026, 11, 10))).toBe("pa");
    expect(run({ jul: "pa" }, new Date(2027, 0, 6))).toBe("pa");
    expect(run({ jul: "av" }, new Date(2026, 11, 10))).toBe("av");
    expect(run(null, new Date(2026, 10, 30))).toBe("av");
    expect(run(null, new Date(2027, 0, 7))).toBe("av");
  });
});
