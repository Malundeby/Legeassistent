import { describe, expect, it } from "vitest";
import { norwegianDate, parseFeed, parseHdirNews, plainText } from "./feeds";

describe("feeds", () => {
  it("reads RSS 2.0 with CDATA and entities", () => {
    const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Tidsskrift &amp; sånt</title>
      <item><title><![CDATA[Ny <b>studie</b> om KOLS]]></title><link>https://tidsskriftet.no/a</link><pubDate>Thu, 26 Nov 2026 12:04:22 +0000</pubDate></item>
      <item><title>Uten lenke</title></item>
      <item><title>Farlig</title><link>javascript:alert(1)</link></item>
    </channel></rss>`;
    const f = parseFeed(xml);
    expect(f.title).toBe("Tidsskrift & sånt");
    expect(f.items).toEqual([{ title: "Ny studie om KOLS", link: "https://tidsskriftet.no/a", date: "2026-11-26T12:04:22.000Z" }]);
  });

  it("reads Atom", () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>
      <entry><title>Første</title><link rel="alternate" href="/sak/1"/><updated>2026-11-20T10:00:00Z</updated></entry></feed>`;
    expect(parseFeed(xml, "https://ex.no").items).toEqual([{ title: "Første", link: "https://ex.no/sak/1", date: "2026-11-20T10:00:00.000Z" }]);
  });

  it("reads Helsedirektoratet's news list", () => {
    const html = `<a href="/tema">Tema og andre lange menypunkter</a>
      <a href="https://www.helsedirektoratet.no/nyheter/ny-utredning-om-mammografi"><h3>Ny utredning om mammografi</h3><span>25. november 2026</span></a>
      <a href="https://www.helsedirektoratet.no/nyheter/ny-utredning-om-mammografi">Ny utredning om mammografi</a>`;
    expect(parseHdirNews(html).items).toEqual([
      { title: "Ny utredning om mammografi", link: "https://www.helsedirektoratet.no/nyheter/ny-utredning-om-mammografi", date: "2026-11-25T12:00:00.000Z" }
    ]);
    expect(norwegianDate("3. mai 2026")).toBe("2026-05-03T12:00:00.000Z");
    expect(plainText("a&#xF8;b &#248; &nbsp;c")).toBe("aøb ø c");
  });
});

describe("feed summaries", () => {
  it("keeps a plain text summary from the description", () => {
    const f = parseFeed(
      `<rss><channel><title>X</title><item><title>A</title><link>https://a.no/1</link><description>&lt;p&gt;New &lt;b&gt;guideline&lt;/b&gt; for asthma&lt;/p&gt;</description></item></channel></rss>`
    );
    expect(f.items[0].summary).toBe("New guideline for asthma");
  });
});
