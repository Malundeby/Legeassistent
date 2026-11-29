/**
 * Fetching and labelling news in the browser, shared by the Lenker news widget
 * and the Nyheter og tall tab. Feeds go through /api/rss and are kept for ten
 * minutes in memory, so switching tabs does not refetch.
 */
import type { Feed, FeedItem } from "@/lib/feeds";
import { BUILTIN_FEEDS, linkHost } from "@/lib/linkBoard";

export type NewsItem = FeedItem & { source: string; feedUrl: string };

const feedCache = new Map<string, { at: number; feed?: Feed; error?: string }>();
const FEED_TTL = 10 * 60 * 1000;

export async function loadFeed(url: string, force = false): Promise<{ feed?: Feed; error?: string }> {
  const hit = feedCache.get(url);
  if (hit && !force && Date.now() - hit.at < FEED_TTL) return hit;
  try {
    const res = await fetch(`/api/rss?url=${encodeURIComponent(url)}`);
    const j = await res.json();
    const out = res.ok ? { at: Date.now(), feed: j as Feed } : { at: Date.now(), error: String(j?.error ?? "Kunne ikke hente") };
    feedCache.set(url, out);
    return out;
  } catch {
    return { error: "Kunne ikke hente nyhetene." };
  }
}

export const feedName = (url: string, feed?: Feed) =>
  BUILTIN_FEEDS.find((f) => f.url === url)?.name ?? feed?.title ?? linkHost(url) ?? url;

/** Loads several feeds and merges them, newest first. */
export async function loadNews(urls: string[], force = false): Promise<{ items: NewsItem[]; errors: string[] }> {
  const results = await Promise.all(urls.map(async (u) => ({ u, r: await loadFeed(u, force) })));
  const items: NewsItem[] = [];
  const errors: string[] = [];
  for (const { u, r } of results) {
    if (r.feed) items.push(...r.feed.items.map((i) => ({ ...i, source: feedName(u, r.feed), feedUrl: u })));
    else errors.push(`${feedName(u)}: ${r.error}`);
  }
  items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return { items, errors };
}

/** A stable colour per source, for the small label in a combined list. */
export function sourceHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function ago(iso?: string): string {
  if (!iso) return "";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 60) return `${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} t`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} d`;
  return new Date(iso).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });
}
