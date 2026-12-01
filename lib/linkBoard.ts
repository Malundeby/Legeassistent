/**
 * The Lenker tab as a start.me-style board: fixed columns of widgets, each
 * widget with one or more tabs. Pure data and functions; the board UI is in
 * app/components/LinkBoard.tsx. Stored per user in user_dashboards.page (or
 * localStorage when signed out), and always checked with cleanBoard() when read.
 */

import { isDueDate } from "./dueDate";

export type WidgetKind = "links" | "notes" | "todo" | "rss" | "search" | "mangel";

export interface BoardLink {
  id: string;
  title: string;
  url: string;
}
export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  /** Deadline as YYYY-MM-DD. */
  due?: string;
}

export interface BoardTab {
  id: string;
  name: string;
  links?: BoardLink[];
  text?: string;
  items?: TodoItem[];
  /** Feed addresses (https) or a built-in source such as "hdir". */
  feeds?: string[];
  /** News filter: comma separated words; an item is shown if any of them is in its title or summary. */
  filter?: string;
  /** Search widgets: id from SEARCH_ENGINES. */
  engine?: string;
}

export const WIDGET_COLORS = ["standard", "gra", "bla", "gronn", "gul", "rod", "lilla", "mork"] as const;
export type WidgetColor = (typeof WIDGET_COLORS)[number];

export interface BoardWidget {
  id: string;
  kind: WidgetKind;
  title: string;
  column: number;
  color: WidgetColor;
  collapsed: boolean;
  tabs: BoardTab[];
  activeTab: string;
  /** Link widgets: a list (default) or a grid of large icons. */
  view?: LinkView;
}

export type LinkView = "liste" | "ikoner";

export interface Board {
  v: 2;
  columns: number;
  background: string;
  /** 0 = solid widgets, up to 0.8 = mostly see-through. */
  transparency: number;
  widgets: BoardWidget[];
}

export const MIN_COLUMNS = 1;
export const MAX_COLUMNS = 7;
const MAX_WIDGETS = 120;
const MAX_TABS = 12;
const MAX_LINKS = 200;
const MAX_TEXT = 20000;
const MAX_ITEMS = 200;
const MAX_FEEDS = 16;

export const FEED_GROUPS = ["Norsk", "Forskning", "Myndigheter"] as const;
export type FeedGroup = (typeof FEED_GROUPS)[number];

export const BUILTIN_FEEDS: { id: string; name: string; url: string; group: FeedGroup; note?: string }[] = [
  { id: "tidsskriftet", name: "Tidsskriftet", url: "https://tidsskriftet.no/rss.xml", group: "Norsk" },
  { id: "fhi", name: "FHI", url: "https://www.fhi.no/rss/nyheter/", group: "Norsk" },
  { id: "hdir", name: "Helsedirektoratet", url: "hdir", group: "Norsk" },
  { id: "sykepleien", name: "Sykepleien", url: "https://sykepleien.no/rss.xml", group: "Norsk" },
  { id: "medscape", name: "Medscape", url: "https://www.medscape.com/cx/rssfeeds/2700.xml", group: "Forskning", note: "kliniske nyheter" },
  { id: "bmj", name: "BMJ", url: "https://www.bmj.com/rss.xml", group: "Forskning" },
  { id: "nejm", name: "NEJM", url: "https://www.nejm.org/action/showFeed?jc=nejm&type=etoc&feed=rss", group: "Forskning" },
  { id: "lancet", name: "The Lancet", url: "https://www.thelancet.com/rssfeed/lancet_online.xml", group: "Forskning" },
  { id: "jama", name: "JAMA", url: "https://jamanetwork.com/rss/site_3/67.xml", group: "Forskning" },
  { id: "ecdc", name: "ECDC", url: "https://www.ecdc.europa.eu/en/taxonomy/term/1307/feed", group: "Myndigheter" },
  { id: "ema", name: "EMA", url: "https://www.ema.europa.eu/en/news.xml", group: "Myndigheter", note: "legemidler i EU" },
  { id: "fda", name: "FDA", url: "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/drugs/rss.xml", group: "Myndigheter", note: "legemidler i USA" }
];

/** Sites a search widget can search. The search opens on the site itself, in a new tab. */
export const SEARCH_ENGINES: {
  id: string;
  name: string;
  hint: string;
  placeholder: string;
  /** Links to these sites in a link widget get a search button. */
  hosts: string[];
  /** Links whose path starts with this get this engine before any whole-site one (a guide on a larger site). */
  pathPrefix?: string;
  /** Links this returns true for get no search button (a single book, where the search would not stay in it). */
  skipLink?: (u: URL) => boolean;
  url: (q: string) => string;
}[] = [
  {
    id: "relis",
    name: "RELIS",
    hint: "Spørsmål og svar om legemidler fra RELIS",
    placeholder: "Søk i RELIS, f.eks. metformin amming",
    hosts: ["relis.no"],
    url: (q) => `https://relis.no/sok/?cases%5Bquery%5D=${encodeURIComponent(q)}`
  },
  {
    id: "koble",
    name: "Koble",
    hint: "Legemidler til barn: dosering og preparater i Koble",
    placeholder: "Søk i Koble, f.eks. amoksicillin",
    hosts: ["koble.info"],
    url: (q) => `https://koble.info/legemidler/?name=${encodeURIComponent(q)}`
  },
  {
    id: "felleskatalogen",
    name: "Felleskatalogen",
    hint: "Preparater, pakninger og preparatomtaler",
    placeholder: "Søk i Felleskatalogen, f.eks. Glucophage",
    hosts: ["felleskatalogen.no"],
    url: (q) => `https://www.felleskatalogen.no/medisin/sok?sokord=${encodeURIComponent(q)}`
  },
  {
    id: "lmh",
    name: "Legemiddelhåndboka",
    hint: "Norsk legemiddelhåndbok: terapi og legemidler",
    placeholder: "Søk i Legemiddelhåndboka, f.eks. metformin",
    hosts: ["legemiddelhandboka.no"],
    url: (q) => `https://www.legemiddelhandboka.no/search?term=${encodeURIComponent(q)}`
  },
  {
    id: "nel",
    name: "NEL",
    hint: "Norsk elektronisk legehåndbok",
    placeholder: "Søk i NEL, f.eks. hyponatremi",
    hosts: ["legehandboka.no"],
    url: (q) => `https://legehandboka.no/sok?q=${encodeURIComponent(q)}`
  },
  {
    id: "metodebok",
    name: "Metodebok",
    hint: "Metodebøker, veiledere og prosedyrer fra sykehusene",
    placeholder: "Søk i Metodebok, f.eks. hyponatremi",
    hosts: ["metodebok.no"],
    skipLink: (u) => u.pathname.toLowerCase().startsWith("/bok/") || u.searchParams.get("action") === "book" || u.searchParams.has("book"),
    url: (q) => `https://metodebok.no/index.php?action=search&phrase=${encodeURIComponent(q)}`
  },
  {
    id: "brukerhandboken",
    name: "Brukerhåndboken",
    hint: "Nasjonal brukerhåndbok i medisinsk biokjemi: analyser og prøvetaking",
    placeholder: "Søk i Brukerhåndboken, f.eks. ferritin",
    hosts: ["brukerhandboken.no"],
    url: (q) => `https://brukerhandboken.no/index.php?action=search&phrase=${encodeURIComponent(q)}`
  },
  {
    id: "pediatri",
    name: "Veileder i pediatri",
    hint: "Generell veileder i pediatri på Helsebiblioteket",
    placeholder: "Søk i pediatriveilederen, f.eks. feberkramper",
    hosts: ["helsebiblioteket.no"],
    pathPrefix: "/innhold/retningslinjer/pediatri",
    url: (q) => `https://www.helsebiblioteket.no/sok/pediatri?q=${encodeURIComponent(q)}`
  }
];

export const searchEngine = (id: string | undefined) => SEARCH_ENGINES.find((e) => e.id === id) ?? SEARCH_ENGINES[0];

/** The search engine for a link's site (relis.no, www.koble.info …), if there is one. */
export function engineForLink(url: string): (typeof SEARCH_ENGINES)[number] | null {
  let u: URL;
  let host: string;
  let path: string;
  try {
    u = new URL(url);
    host = u.hostname.toLowerCase().replace(/^www\./, "");
    path = u.pathname.toLowerCase();
  } catch {
    return null;
  }
  const onHost = SEARCH_ENGINES.filter((e) => e.hosts.includes(host) && !e.skipLink?.(u));
  return onHost.find((e) => e.pathPrefix && path.startsWith(e.pathPrefix)) ?? onHost.find((e) => !e.pathPrefix) ?? null;
}

/** Address that searches for `query`, or null when the query is empty. */
export function searchUrl(engineId: string | undefined, query: string): string | null {
  const q = query.trim().slice(0, 300);
  return q ? searchEngine(engineId).url(q) : null;
}

/** Words in a news filter, lower case. */
export function filterWords(filter: string | undefined): string[] {
  return (filter ?? "")
    .split(",")
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length > 1)
    .slice(0, 20);
}

/** True when the item matches one of the words (or there are no words). */
export function matchesFilter(words: string[], text: string): boolean {
  if (words.length === 0) return true;
  const t = text.toLowerCase();
  return words.some((w) => t.includes(w));
}

let seq = 0;
export const newId = (prefix = "w") => `${prefix}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** A link address that is safe to open: http(s), or a path on this site. */
export function cleanUrl(raw: unknown): string | null {
  const s = str(raw, 2000).trim();
  if (!s) return null;
  if (s.startsWith("//")) return null;
  if (s.startsWith("/")) return s;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function cleanFeed(raw: unknown): string | null {
  const s = str(raw, 2000).trim();
  if (BUILTIN_FEEDS.some((f) => f.url === s)) return s;
  const u = cleanUrl(s);
  return u && u.startsWith("https://") ? u : null;
}

function cleanTab(raw: unknown, kind: WidgetKind): BoardTab | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const tab: BoardTab = { id: str(r.id, 60) || newId("t"), name: str(r.name, 60).trim() };
  if (kind === "links") {
    tab.links = (Array.isArray(r.links) ? r.links : [])
      .slice(0, MAX_LINKS)
      .map((l) => {
        const o = (l ?? {}) as Record<string, unknown>;
        const url = cleanUrl(o.url);
        return url ? { id: str(o.id, 60) || newId("l"), title: str(o.title, 200).trim() || url, url } : null;
      })
      .filter((l): l is BoardLink => l !== null);
  } else if (kind === "notes") {
    tab.text = str(r.text, MAX_TEXT);
  } else if (kind === "todo") {
    tab.items = (Array.isArray(r.items) ? r.items : [])
      .slice(0, MAX_ITEMS)
      .map((i) => {
        const o = (i ?? {}) as Record<string, unknown>;
        const text = str(o.text, 500).trim();
        if (!text) return null;
        const item: TodoItem = { id: str(o.id, 60) || newId("i"), text, done: o.done === true };
        if (isDueDate(o.due)) item.due = o.due;
        return item;
      })
      .filter((i): i is TodoItem => i !== null);
  } else if (kind === "search") {
    tab.engine = searchEngine(str(r.engine, 40)).id;
  } else if (kind === "mangel") {
    /* no settings */
  } else {
    tab.feeds = (Array.isArray(r.feeds) ? r.feeds : [])
      .map(cleanFeed)
      .filter((f): f is string => f !== null)
      .slice(0, MAX_FEEDS);
    const filter = str(r.filter, 200).trim();
    if (filter) tab.filter = filter;
  }
  return tab;
}

export function cleanWidget(raw: unknown, columns: number): BoardWidget | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind: WidgetKind =
    r.kind === "notes" || r.kind === "todo" || r.kind === "rss" || r.kind === "search" || r.kind === "mangel" ? r.kind : "links";
  const tabs = (Array.isArray(r.tabs) ? r.tabs : [])
    .slice(0, MAX_TABS)
    .map((t) => cleanTab(t, kind))
    .filter((t): t is BoardTab => t !== null);
  if (tabs.length === 0) tabs.push(emptyTab(kind));
  const activeTab = tabs.some((t) => t.id === r.activeTab) ? String(r.activeTab) : tabs[0].id;
  const w: BoardWidget = {
    id: str(r.id, 60) || newId(),
    kind,
    title: str(r.title, 80).trim() || DEFAULT_TITLES[kind],
    column: clamp(Math.round(Number(r.column) || 0), 0, columns - 1),
    color: (WIDGET_COLORS as readonly string[]).includes(String(r.color)) ? (r.color as WidgetColor) : "standard",
    collapsed: r.collapsed === true,
    tabs,
    activeTab
  };
  if (kind === "links" && r.view === "ikoner") w.view = "ikoner";
  return w;
}

/** Checks everything read from storage. Unknown or broken parts are dropped, never trusted. */
export function cleanBoard(raw: unknown): Board | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 2) return null;
  const columns = clamp(Math.round(Number(r.columns) || 4), MIN_COLUMNS, MAX_COLUMNS);
  const widgets = (Array.isArray(r.widgets) ? r.widgets : [])
    .slice(0, MAX_WIDGETS)
    .map((w) => cleanWidget(w, columns))
    .filter((w): w is BoardWidget => w !== null);
  const t = Number(r.transparency);
  return {
    v: 2,
    columns,
    background: str(r.background, 40) || "standard",
    transparency: Number.isFinite(t) ? clamp(t, 0, 0.8) : 0,
    widgets
  };
}

export const DEFAULT_TITLES: Record<WidgetKind, string> = {
  links: "Lenker",
  notes: "Notater",
  todo: "Oppgaver",
  rss: "Nyheter",
  search: "RELIS",
  mangel: "Legemiddelmangel"
};

export function emptyTab(kind: WidgetKind, name = ""): BoardTab {
  const id = newId("t");
  if (kind === "links") return { id, name, links: [] };
  if (kind === "notes") return { id, name, text: "" };
  if (kind === "todo") return { id, name, items: [] };
  if (kind === "search") return { id, name, engine: SEARCH_ENGINES[0].id };
  if (kind === "mangel") return { id, name };
  return { id, name, feeds: [] };
}

export function newWidget(kind: WidgetKind, column: number, engine?: string): BoardWidget {
  const tab = emptyTab(kind);
  if (kind === "rss") tab.feeds = [BUILTIN_FEEDS[0].url];
  let title = DEFAULT_TITLES[kind];
  if (kind === "search") {
    tab.engine = searchEngine(engine).id;
    title = searchEngine(engine).name;
  }
  return { id: newId(), kind, title, column, color: "standard", collapsed: false, tabs: [tab], activeTab: tab.id };
}

/** A copy of `list` with the item at `from` moved to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(clamp(to, 0, out.length), 0, item);
  return out;
}

/**
 * Where a dragged row lands: the number of the other rows whose middle is
 * above the pointer. `mids` are the rows' middles before the drag started.
 */
export function dropIndex(mids: number[], from: number, y: number): number {
  return mids.filter((m, i) => i !== from && m < y).length;
}

/** The column with the fewest widgets, for adding new ones. */
export function shortestColumn(board: Board): number {
  const counts = Array.from({ length: board.columns }, () => 0);
  for (const w of board.widgets) counts[w.column]++;
  return counts.indexOf(Math.min(...counts));
}

/** Widgets of one column, in order. */
export const columnWidgets = (board: Board, column: number) => board.widgets.filter((w) => w.column === column);

/**
 * Moves a widget to a column, before the widget `beforeId` (or last). Order
 * within a column is the order in board.widgets.
 */
export function moveWidget(board: Board, id: string, column: number, beforeId: string | null): Board {
  const w = board.widgets.find((x) => x.id === id);
  if (!w || id === beforeId) return board;
  const rest = board.widgets.filter((x) => x.id !== id);
  const moved = { ...w, column: clamp(column, 0, board.columns - 1) };
  let at = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1;
  if (at === -1) {
    // After the last widget of that column.
    let last = -1;
    rest.forEach((x, i) => {
      if (x.column === moved.column) last = i;
    });
    at = last + 1;
  }
  rest.splice(at, 0, moved);
  return { ...board, widgets: rest };
}

/** Fewer columns: widgets in removed columns move to the last remaining one. */
export function setColumns(board: Board, columns: number): Board {
  const c = clamp(Math.round(columns), MIN_COLUMNS, MAX_COLUMNS);
  return { ...board, columns: c, widgets: board.widgets.map((w) => (w.column >= c ? { ...w, column: c - 1 } : w)) };
}

export function updateWidget(board: Board, id: string, fn: (w: BoardWidget) => BoardWidget): Board {
  return { ...board, widgets: board.widgets.map((w) => (w.id === id ? fn(w) : w)) };
}

export function updateTab(w: BoardWidget, tabId: string, fn: (t: BoardTab) => BoardTab): BoardWidget {
  return { ...w, tabs: w.tabs.map((t) => (t.id === tabId ? fn(t) : t)) };
}

/** A starting board from the standard link collection, spread over the columns. */
export function defaultBoard(boxes: { title: string; items: { label: string; url: string }[] }[], columns = 4): Board {
  const widgets: BoardWidget[] = boxes.map((box, i) => {
    const tab: BoardTab = {
      id: newId("t"),
      name: "",
      links: box.items.map((it) => ({ id: newId("l"), title: it.label, url: cleanUrl(it.url) ?? it.url }))
    };
    return { id: newId(), kind: "links", title: box.title, column: i % columns, color: "standard", collapsed: false, tabs: [tab], activeTab: tab.id };
  });
  const news = newWidget("rss", boxes.length % columns);
  news.tabs[0].feeds = BUILTIN_FEEDS.filter((f) => f.group === "Norsk").map((f) => f.url);
  widgets.push(news);
  widgets.unshift(newWidget("search", 0));
  return { v: 2, columns, background: "standard", transparency: 0, widgets };
}

/** Domain of a link, for its icon. Null for links on this site. */
export function linkHost(url: string): string | null {
  try {
    return url.startsWith("/") ? null : new URL(url).hostname;
  } catch {
    return null;
  }
}
