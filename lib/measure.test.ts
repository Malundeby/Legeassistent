import { describe, expect, it } from "vitest";
import { fitView, formatLength, mmPerPx, parseMm, toImage, zoomAt } from "./measure";

const line = (x: number) => ({ id: "c", a: { x: 0, y: 0 }, b: { x, y: 0 } });

describe("measure", () => {
  it("calibrates and formats lengths", () => {
    const per = mmPerPx({ line: line(200), mm: 10 });
    expect(per).toBeCloseTo(0.05);
    expect(formatLength(170, per)).toBe("8,5 mm");
    expect(formatLength(2840, per)).toBe("14,2 cm");
    expect(formatLength(244.6, null)).toBe("245 px");
    expect(mmPerPx({ line: line(1), mm: 10 })).toBeNull();
    expect(mmPerPx(null)).toBeNull();
  });
  it("parses millimetres and centimetres", () => {
    expect(parseMm("10")).toBe(10);
    expect(parseMm("10,5")).toBe(10.5);
    expect(parseMm("1.5 cm")).toBe(15);
    expect(parseMm("abc")).toBeNull();
    expect(parseMm("0")).toBeNull();
  });
  it("fits and zooms around the cursor", () => {
    const v = fitView(2000, 1000, 1032, 532);
    expect(v.s).toBeCloseTo(0.5);
    const z = zoomAt(v, 2, 300, 200);
    const before = toImage(v, 300, 200);
    const after = toImage(z, 300, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(z.s).toBeCloseTo(1);
    expect(zoomAt(v, 1e9, 0, 0).s).toBe(16);
  });
});
