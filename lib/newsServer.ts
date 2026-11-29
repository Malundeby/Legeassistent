/**
 * SERVER-ONLY. Fetches one news source (an RSS/Atom address, or "hdir" for
 * Helsedirektoratet's news page) and parses it. Shared by /api/rss and the
 * news suggestions in the admin panel.
 */
import { parseFeed, parseHdirNews, type Feed } from "@/lib/feeds";
import { FetchError, fetchPublic } from "@/lib/safeFetch";

const HDIR_NEWS = "https://www.helsedirektoratet.no/nyheter";

export async function fetchNewsSource(raw: string): Promise<Feed> {
  if (raw === "hdir") {
    const page = await fetchPublic(HDIR_NEWS, { accept: "text/html", maxBytes: 3 * 1024 * 1024 });
    return parseHdirNews(new TextDecoder().decode(page.bytes));
  }
  const res = await fetchPublic(raw, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5" });
  const charset = res.contentType.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
  let text: string;
  try {
    text = new TextDecoder(charset).decode(res.bytes);
  } catch {
    text = new TextDecoder().decode(res.bytes);
  }
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(text)) throw new FetchError("Adressen er ikke en RSS- eller Atom-strøm.", 415);
  return parseFeed(text, res.url.toString());
}
