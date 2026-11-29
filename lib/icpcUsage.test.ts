import { describe, expect, it } from "vitest";
import { cleanUsage, favorites, isIcpcCode, topUsed, withCopy, withStar } from "./icpcUsage";

describe("ICPC-2 favourites and copy counts", () => {
  it("accepts only real code shapes", () => {
    expect(isIcpcCode("R74")).toBe(true);
    expect(isIcpcCode("r74")).toBe(false);
    expect(isIcpcCode("R7")).toBe(false);
    expect(isIcpcCode(74)).toBe(false);
  });

  it("cleans rows from the database", () => {
    const m = cleanUsage([
      { code: "R74", starred: true, copies: 3, last_copied_at: "2026-11-29T10:00:00Z" },
      { code: "bad", starred: true, copies: 1 },
      { code: "L84", starred: "yes", copies: -2 },
      null
    ]);
    expect([...m.keys()]).toEqual(["R74", "L84"]);
    expect(m.get("L84")).toEqual({ code: "L84", starred: false, copies: 0, lastCopiedAt: null });
    expect(cleanUsage("nope").size).toBe(0);
  });

  it("lists favourites in code order", () => {
    let m = cleanUsage([]);
    m = withStar(m, "R74", true);
    m = withStar(m, "A04", true);
    m = withStar(m, "L84", true);
    m = withStar(m, "L84", false);
    expect(favorites(m)).toEqual(["A04", "R74"]);
  });

  it("ranks the most copied codes and keeps the top 10", () => {
    let m = cleanUsage([]);
    m = withCopy(m, "R74", "2026-11-01T00:00:00Z");
    m = withCopy(m, "R74", "2026-11-02T00:00:00Z");
    m = withCopy(m, "L84", "2026-11-03T00:00:00Z");
    m = withCopy(m, "U71", "2026-11-04T00:00:00Z");
    m = withStar(m, "A04", true);
    expect(topUsed(m).map((u) => u.code)).toEqual(["R74", "U71", "L84"]);
    expect(m.get("R74")?.copies).toBe(2);

    for (let i = 10; i < 30; i++) m = withCopy(m, `T${i}`);
    expect(topUsed(m)).toHaveLength(10);
    expect(topUsed(m)[0].code).toBe("R74");
  });

  it("keeps the star when a code is copied", () => {
    const m = withCopy(withStar(cleanUsage([]), "R74", true), "R74");
    expect(m.get("R74")).toMatchObject({ starred: true, copies: 1 });
  });
});
