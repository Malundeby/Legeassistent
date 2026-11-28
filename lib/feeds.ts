/**
 * Reads news items from RSS 2.0 and Atom feeds, and from Helsedirektoratet's
 * news page (which has no feed). Small and forgiving on purpose: only title,
 * link and date are used, and every value is plain text.
 */

export interface FeedItem {
  title: string;
  link: string;
  /** ISO date, when known. */
  date?: string;
  /** Start of the description, plain text; used by the news filter. */
  summary?: string;
}

export interface Feed {
  title: string;
  items: FeedItem[];
}

const MAX_ITEMS = 30;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Text content of an XML/HTML snippet: CDATA unwrapped, tags removed, entities decoded, spaces collapsed. */
export function plainText(s: string): string {
  const unwrapped = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  return decodeEntities(unwrapped.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

const httpLink = (s: string, base?: string): string | null => {
  try {
    const u = new URL(s.trim(), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
};

const isoDate = (s: string | undefined): string | undefined => {
  if (!s) return undefined;
  const t = Date.parse(plainText(s));
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};

const tag = (block: string, name: string): string | undefined => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m?.[1];
};

export function parseFeed(xml: string, base?: string): Feed {
  const items: FeedItem[] = [];
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const channel = tag(xml, isAtom ? "feed" : "channel") ?? xml;
  const header = channel.split(/<(?:item|entry)[\s>]/i)[0];
  const title = plainText(tag(header, "title") ?? "");

  const blocks = xml.match(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  for (const b of blocks) {
    const t = plainText(tag(b, "title") ?? "");
    let link: string | null = null;
    if (isAtom) {
      const alt = b.match(/<link\b[^>]*rel=["']alternate["'][^>]*>/i)?.[0] ?? b.match(/<link\b[^>]*>/i)?.[0];
      const href = alt?.match(/href=["']([^"']+)["']/i)?.[1];
      link = href ? httpLink(decodeEntities(href), base) : null;
    } else {
      link = httpLink(plainText(tag(b, "link") ?? ""), base) ?? httpLink(plainText(tag(b, "guid") ?? ""), base);
    }
    if (!t || !link || (blocks.length > 1 && t.length < 20 && title.toLowerCase().startsWith(t.toLowerCase()))) continue;
    const date = isoDate(tag(b, "pubDate") ?? tag(b, "dc:date") ?? tag(b, "updated") ?? tag(b, "published"));
    const desc = plainText(plainText(tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content:encoded") ?? tag(b, "content") ?? "")).slice(0, 400);
    items.push(desc ? { title: t, link, date, summary: desc } : { title: t, link, date });
    if (items.length >= MAX_ITEMS) break;
  }
  return { title, items };
}

const MONTHS = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];

/** "25. november 2026" → ISO date (noon UTC, so it stays the same day in Norway). */
export function norwegianDate(s: string): string | undefined {
  const m = s.toLowerCase().match(/(\d{1,2})\.\s*([a-zæøå]+)\s+(\d{4})/);
  if (!m) return undefined;
  const month = MONTHS.indexOf(m[2]);
  if (month < 0) return undefined;
  return new Date(Date.UTC(Number(m[3]), month, Number(m[1]), 12)).toISOString();
}

/** News list on https://www.helsedirektoratet.no/nyheter: links to /nyheter/<slug> with title and date. */
export function parseHdirNews(html: string): Feed {
  const items: FeedItem[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href="((?:https:\/\/www\.helsedirektoratet\.no)?\/nyheter\/[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const link = httpLink(m[1], "https://www.helsedirektoratet.no");
    if (!link || seen.has(link)) continue;
    const inner = m[2];
    const heading = inner.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
    const text = plainText(inner);
    const date = norwegianDate(text);
    let title = plainText(heading ?? "");
    if (!title) title = text.split(/\s\d{1,2}\.\s*[a-zæøå]+\s+\d{4}/i)[0].trim();
    if (title.length < 6) continue;
    seen.add(link);
    items.push({ title: title.slice(0, 200), link, date });
    if (items.length >= MAX_ITEMS) break;
  }
  return { title: "Helsedirektoratet", items };
}
