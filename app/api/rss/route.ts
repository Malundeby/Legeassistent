import { NextResponse, type NextRequest } from "next/server";
import { parseFeed, parseHdirNews } from "@/lib/feeds";
import { FetchError, fetchPublic } from "@/lib/safeFetch";
import { clientKey, throttle } from "@/lib/email";

/**
 * News for the RSS widget on the Lenker tab. Browsers cannot read other sites'
 * feeds directly, so this fetches the feed (https only, public addresses only)
 * and returns just titles, links and dates as JSON. "hdir" reads
 * Helsedirektoratet's news page, which has no feed. Cached for 15 minutes.
 */

export const runtime = "nodejs";

const HDIR_NEWS = "https://www.helsedirektoratet.no/nyheter";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "Mangler url" }, { status: 400 });
  if (!throttle(`rss:${clientKey(request)}`, 60, 60 * 1000)) {
    return NextResponse.json({ error: "For mange forespørsler. Prøv igjen om litt." }, { status: 429 });
  }

  try {
    if (raw === "hdir") {
      const page = await fetchPublic(HDIR_NEWS, { accept: "text/html", maxBytes: 3 * 1024 * 1024 });
      return ok(parseHdirNews(new TextDecoder().decode(page.bytes)));
    }
    const res = await fetchPublic(raw, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5" });
    const charset = res.contentType.match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
    let text: string;
    try {
      text = new TextDecoder(charset).decode(res.bytes);
    } catch {
      text = new TextDecoder().decode(res.bytes);
    }
    if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(text)) {
      return NextResponse.json({ error: "Adressen er ikke en RSS- eller Atom-strøm." }, { status: 415 });
    }
    return ok(parseFeed(text, res.url.toString()));
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError("Kunne ikke hente nyhetene.");
    return NextResponse.json({ error: err.message }, { status: err.status >= 400 && err.status < 600 ? err.status : 400 });
  }
}

function ok(feed: unknown) {
  return NextResponse.json(feed, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600" } });
}
