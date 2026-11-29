import { describe, expect, it } from "vitest";
import { cleanGroup, cleanUsage, favoriteGroups, favorites, groupNames, isIcpcCode, topUsed, withCopy, withGroup, withRenamedGroup, withStar, withoutCopies, cleanTags, withTags, tagMatches } from "./icpcUsage";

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
    expect(m.get("L84")).toEqual({ code: "L84", starred: false, copies: 0, lastCopiedAt: null, group: null, tags: [] });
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

  it("sorts favourites into groups", () => {
    expect(cleanGroup("  Luft   veier ")).toBe("Luft veier");
    expect(cleanGroup("   ")).toBeNull();
    expect(cleanGroup("x".repeat(60))).toHaveLength(40);

    let m = cleanUsage([{ code: "R74", starred: true, copies: 0, grp: "Luftveier" }]);
    m = withGroup(m, "R78", "Luftveier");
    m = withGroup(m, "P76", "Psykisk");
    m = withStar(m, "A04", true);
    m = withGroup(m, "L84", "Muskel");
    m = withStar(m, "L84", false);
    expect(favoriteGroups(m)).toEqual([
      { name: "Luftveier", codes: ["R74", "R78"] },
      { name: "Psykisk", codes: ["P76"] },
      { name: null, codes: ["A04"] }
    ]);
    expect(groupNames(m)).toEqual(["Luftveier", "Psykisk"]);

    m = withRenamedGroup(m, "Psykisk", "Psyke");
    expect(m.get("P76")?.group).toBe("Psyke");
    m = withRenamedGroup(m, "Luftveier", "  ");
    expect(favoriteGroups(m).map((g) => g.name)).toEqual(["Psyke", null]);
  });

  it("resets the copy counts but keeps stars and groups", () => {
    let m = withGroup(withCopy(cleanUsage([]), "R74"), "R74", "Luftveier");
    m = withCopy(m, "L84");
    m = withoutCopies(m);
    expect(topUsed(m)).toEqual([]);
    expect(m.get("R74")).toMatchObject({ starred: true, group: "Luftveier", copies: 0 });
  });

  it("keeps the user's keywords and finds codes by them", () => {
    expect(cleanTags(" Førerkort, attest ,førerkort,, ")).toEqual(["Førerkort", "attest"]);
    expect(cleanTags(["a".repeat(40)])[0]).toHaveLength(24);
    expect(cleanTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(8);
    expect(cleanTags(42)).toEqual([]);

    let m = withTags(cleanUsage([]), "T90", "førerkort, diabetes");
    m = withTags(m, "N88", ["Førerkort"]);
    m = withTags(m, "K86", "blodtrykk");
    expect(m.get("T90")).toMatchObject({ starred: true, tags: ["førerkort", "diabetes"] });
    expect(tagMatches(m, "fører").map((x) => x.code)).toEqual(["N88", "T90"]);
    expect(tagMatches(m, "forerkort")).toEqual([]);
    expect(tagMatches(m, "blod")).toEqual([{ code: "K86", tag: "blodtrykk" }]);
    expect(tagMatches(withStar(m, "K86", false), "blod")).toEqual([]);
    expect(tagMatches(m, " ")).toEqual([]);
  });
});
