import { NextResponse, type NextRequest } from "next/server";
import { fetchNewsSource } from "@/lib/newsServer";
import { FetchError } from "@/lib/safeFetch";
import { clientKey, throttle } from "@/lib/email";

/**
 * News for the RSS widget on the Lenker tab. Browsers cannot read other sites'
 * feeds directly, so this fetches the feed (https only, public addresses only)
 * and returns just titles, links and dates as JSON. "hdir" reads
 * Helsedirektoratet's news page, which has no feed. Cached for 15 minutes.
 */

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "Mangler url" }, { status: 400 });
  if (!throttle(`rss:${clientKey(request)}`, 60, 60 * 1000)) {
    return NextResponse.json({ error: "For mange forespørsler. Prøv igjen om litt." }, { status: 429 });
  }

  try {
    return ok(await fetchNewsSource(raw));
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError("Kunne ikke hente nyhetene.");
    return NextResponse.json({ error: err.message }, { status: err.status >= 400 && err.status < 600 ? err.status : 400 });
  }
}

function ok(feed: unknown) {
  return NextResponse.json(feed, { headers: { "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=3600" } });
}
