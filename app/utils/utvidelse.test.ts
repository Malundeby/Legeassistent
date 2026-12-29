import { beforeAll, describe, expect, it } from "vitest";

type P = { id: string; title: string; body: string; code: string | null; path: string; own: boolean };
interface Kjerne {
  codeBefore(t: string): { code: string; length: number } | null;
  codeMap(p: P[]): Map<string, P>;
  search(p: P[], q: string, mode: "navn" | "alt"): P[];
  excerpt(b: string, q: string): string[];
}
let k: Kjerne;
beforeAll(async () => {
  // @ts-expect-error plain script shared with the browser extension
  await import("../../extension/kjerne.js");
  k = (globalThis as unknown as { LAFraser: Kjerne }).LAFraser;
});

const list: P[] = [
  { id: "1", title: "Rygg normal", body: "Fri bevegelighet.", code: "rygg", path: "Undersøkelse", own: false },
  { id: "2", title: "Min egen", body: "Mitt notat.", code: "rygg", path: "", own: true },
  { id: "3", title: "Isjias", body: "Smerter i korsryggen.", code: null, path: "Anamnese", own: false },
];

describe("utvidelsen", () => {
  it("kjenner igjen hurtigkode bare etter mellomrom eller linjestart", () => {
    expect(k.codeBefore(".Rygg")).toEqual({ code: "rygg", length: 5 });
    expect(k.codeBefore("Status:\n.øre")).toEqual({ code: "øre", length: 4 });
    expect(k.codeBefore("Uten smerter.rygg")).toBeNull();
    expect(k.codeBefore("www.vg.no")).toBeNull();
  });
  it("lar egen frase vinne over fellesfrase", () => expect(k.codeMap(list).get("rygg")!.id).toBe("2"));
  it("skiller mellom søk i navn og i hele teksten", () => {
    expect(k.search(list, "rygg", "navn").map((p) => p.id).sort()).toEqual(["1", "2"]);
    expect(k.search(list, "rygg", "alt").map((p) => p.id)).toContain("3");
    expect(k.search(list, "", "alt")).toEqual([]);
  });
  it("markerer ordet i utdraget", () => expect(k.excerpt("Smerter i korsryggen.", "rygg")[1]).toBe("rygg"));
});
