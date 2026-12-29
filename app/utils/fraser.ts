/**
 * Frasekatalog: pure helpers for the category tree, sorting and search.
 * Categories form a tree of any depth; phrases hang on any category.
 */

export interface PhraseCategory {
  id: string;
  parent_id: string | null;
  name: string;
  sort_order: number | null;
}

export interface Phrase {
  id: string;
  category_id: string;
  title: string;
  body: string;
  sort_order: number | null;
  /** Hurtigkode without the leading dot, e.g. "rygg" for ".rygg". */
  shortcut?: string | null;
  updated_at?: string;
}

export interface UserPhrase {
  id: string;
  title: string;
  body: string;
  shortcut?: string | null;
  /** The shared phrase this one was copied from, and how new that one was then. */
  source_phrase_id?: string | null;
  source_updated_at?: string | null;
}

/** "navn": title and hurtigkode only. "alt": also text and category. */
export type SearchMode = "navn" | "alt";

/** What the user typed as hurtigkode, without dot and in lower case. Empty gives null. */
export function cleanShortcut(raw: string): string | null {
  return raw.trim().replace(/^\.+/, "").toLocaleLowerCase("nb").normalize("NFC") || null;
}

export function shortcutError(code: string | null): string | null {
  if (code === null || /^[a-z0-9æøåäöéü_-]{1,40}$/.test(code)) return null;
  return "Hurtigkoden kan bare ha bokstaver, tall, bindestrek og understrek, uten mellomrom (høyst 40 tegn).";
}

/** True when the shared phrase has changed after the user made a copy of it. */
export function sourceChanged(p: UserPhrase, index: PhraseIndex): boolean {
  const src = p.source_phrase_id ? index.phraseById.get(p.source_phrase_id) : undefined;
  if (!src?.updated_at || !p.source_updated_at) return false;
  return Date.parse(src.updated_at) > Date.parse(p.source_updated_at);
}

/** The user's own phrases that match, hurtigkode and title hits first. */
export function searchUserPhrases(list: UserPhrase[], query: string, mode: SearchMode = "alt"): UserPhrase[] {
  const words = searchWords(query);
  if (!words.length) return [];
  return list
    .map((p) => ({ p, score: matchScore(words, p.title, p.shortcut, mode === "alt" ? p.body : "") }))
    .filter((h) => h.score >= 0)
    .sort((a, b) => b.score - a.score || a.p.title.localeCompare(b.p.title, "nb"))
    .map((h) => h.p);
}

function searchWords(query: string): string[] {
  return normalize(query)
    .split(/\s+/)
    .map((w) => w.replace(/^\.+/, ""))
    .filter(Boolean);
}

/** -1 when a word is missing; otherwise higher for hits in hurtigkode, then title. */
function matchScore(words: string[], title: string, shortcut: string | null | undefined, rest: string): number {
  const t = normalize(title);
  const code = shortcut ?? "";
  const r = normalize(rest);
  let score = 0;
  for (const w of words) {
    if (code === w) score += 1000;
    else if (code.includes(w)) score += 100;
    else if (t.includes(w)) score += 10;
    else if (!r.includes(w)) return -1;
  }
  return score;
}

/** Explicit sort_order first (ascending), then alphabetically (Norwegian collation). */
export function compareOrdered(
  a: { sort_order: number | null },
  b: { sort_order: number | null },
  nameA: string,
  nameB: string
): number {
  const ao = a.sort_order;
  const bo = b.sort_order;
  if (ao !== null && bo !== null && ao !== bo) return ao - bo;
  if (ao !== null && bo === null) return -1;
  if (ao === null && bo !== null) return 1;
  return nameA.localeCompare(nameB, "nb", { sensitivity: "base", numeric: true });
}

export interface PhraseIndex {
  categories: Map<string, PhraseCategory>;
  children: Map<string | null, PhraseCategory[]>;
  phrases: Map<string, Phrase[]>;
  phraseById: Map<string, Phrase>;
  counts: Map<string, number>;
}

export function buildIndex(categories: PhraseCategory[], phrases: Phrase[]): PhraseIndex {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const children = new Map<string | null, PhraseCategory[]>();
  for (const c of categories) {
    // Orphans (parent missing) are shown at the top level rather than lost.
    const parent = c.parent_id && catMap.has(c.parent_id) ? c.parent_id : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(c);
  }
  children.forEach((list) => list.sort((a, b) => compareOrdered(a, b, a.name, b.name)));

  const byCat = new Map<string, Phrase[]>();
  for (const p of phrases) {
    if (!catMap.has(p.category_id)) continue;
    if (!byCat.has(p.category_id)) byCat.set(p.category_id, []);
    byCat.get(p.category_id)!.push(p);
  }
  byCat.forEach((list) => list.sort((a, b) => compareOrdered(a, b, a.title, b.title)));

  const counts = new Map<string, number>();
  const visiting = new Set<string>();
  const count = (id: string): number => {
    if (counts.has(id)) return counts.get(id)!;
    if (visiting.has(id)) return 0; // guards against accidental cycles
    visiting.add(id);
    let n = byCat.get(id)?.length ?? 0;
    for (const child of children.get(id) ?? []) n += count(child.id);
    visiting.delete(id);
    counts.set(id, n);
    return n;
  };
  categories.forEach((c) => count(c.id));

  return {
    categories: catMap,
    children,
    phrases: byCat,
    phraseById: new Map(phrases.map((p) => [p.id, p])),
    counts,
  };
}

/** Names from the root down to (and including) the given category. */
export function categoryPath(index: PhraseIndex, id: string | null): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let cur = id ? index.categories.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    names.unshift(cur.name);
    cur = cur.parent_id ? index.categories.get(cur.parent_id) : undefined;
  }
  return names;
}

/** All descendant category ids, including the category itself. */
export function descendantIds(index: PhraseIndex, id: string): string[] {
  const out: string[] = [];
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    if (out.includes(cur)) continue;
    out.push(cur);
    for (const c of index.children.get(cur) ?? []) stack.push(c.id);
  }
  return out;
}

export function normalize(text: string): string {
  return text.toLocaleLowerCase("nb").normalize("NFC");
}

/** Every word must appear in the searched fields. Hurtigkode hits rank first, then title hits. */
export function searchPhrases(index: PhraseIndex, query: string, mode: SearchMode = "alt", limit = 80): Phrase[] {
  const words = searchWords(query);
  if (!words.length) return [];
  const hits: { p: Phrase; score: number }[] = [];
  index.phraseById.forEach((p) => {
    if (!index.categories.has(p.category_id)) return;
    const rest = mode === "alt" ? `${p.body} ${categoryPath(index, p.category_id).join(" ")}` : "";
    const score = matchScore(words, p.title, p.shortcut, rest);
    if (score >= 0) hits.push({ p, score });
  });
  hits.sort((a, b) => b.score - a.score || a.p.title.localeCompare(b.p.title, "nb"));
  return hits.slice(0, limit).map((h) => h.p);
}

/**
 * Moves one item up or down among its siblings and returns the full new
 * order as explicit sort_order values (0..n-1), ready to save.
 */
export function moveInList(ids: string[], id: string, dir: -1 | 1): { id: string; sort_order: number }[] | null {
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next.map((x, n) => ({ id: x, sort_order: n }));
}

/** Rough check for things that look like patient identifiers (11-digit fødselsnummer). */
export function looksLikePersonalId(text: string): boolean {
  return /(?<!\d)\d{6}\s?\d{5}(?!\d)/.test(text);
}
