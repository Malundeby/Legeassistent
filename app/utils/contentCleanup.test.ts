import { describe, expect, it } from "vitest";
import { cleanContentRows, SUKK_URL } from "./contentCleanup";
import type { ContentItemRow } from "./contentItems";

const row = (slug: string, url = `/${slug}`) => ({ slug, url, title: slug }) as ContentItemRow;

describe("cleanContentRows", () => {
  it("viser hver kalkulator én gang", () => {
    expect(cleanContentRows([row("ccs"), row("ccs-angina"), row("act"), row("act-asthma"), row("act-child"), row("cat"), row("cat-copd")]).map((r) => r.slug))
      .toEqual(["ccs", "act", "act-child", "cat"]);
  });
  it("beholder kopien når originalen mangler", () => {
    expect(cleanContentRows([row("ccs-angina")])).toHaveLength(1);
  });
  it("lenker SUKK-S til skjemaet", () => {
    expect(cleanContentRows([row("obs-sukk-s", "https://www.google.com/search?q=SUKK-S+sk%C3%A5r")])[0].url).toBe(SUKK_URL);
  });
});
