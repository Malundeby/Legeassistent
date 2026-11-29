/**
 * Diagnosis search in ICPC-2 for the Diagnoser tab. Runs in the browser on
 * public/icpc2.json (built by scripts/build_icpc2.py from Helsedirektoratet's
 * FAT and the extended term set). Every word in the query must match a word in
 * the code's title, search terms, inclusions or ICD-10 terms, as the start of
 * the word, inside a longer word, or with a small typo. Disease codes (70-99)
 * rank above symptom codes (01-29), which rank above process codes (30-69).
 */

export interface IcpcCode {
  c: string;
  t: string;
  /** d = sykdom (70-99), s = symptom/plage (01-29), p = prosess (30-69). */
  k: "d" | "s" | "p";
  inc?: string[];
  exc?: [string, string][];
  kriterie?: string;
  merk?: string;
  vurder?: [string, string][];
  icd?: [string, string];
  icdTerms?: [string, string][];
  syn?: string[];
}

/** The kind of an ICPC-2 code from its number: 01-29 symptom, 30-69 process, 70-99 disease. */
export function icpcKind(code: string): IcpcCode["k"] {
  const n = Number(code.slice(1, 3));
  return n < 30 ? "s" : n < 70 ? "p" : "d";
}

/** The label shown after the code name, e.g. "L01 Nakke symptomer/plager [Symptomdiagnose]". */
export const KIND_TAG: Record<IcpcCode["k"], string> = { s: "Symptomdiagnose", p: "Prosesskode", d: "Sykdomsdiagnose" };

export interface IcpcData {
  year: string;
  source: string;
  chapters: Record<string, string>;
  codes: IcpcCode[];
}

export interface Hit {
  code: IcpcCode;
  score: number;
  /** The term that matched best, when it is not the title. */
  via?: string;
}

/** Lower case, æ → ae, ø → oe, å → aa and accents removed, so spellings without æøå still match. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");
}

const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Damerau-Levenshtein distance, giving up above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

/** How well a query word matches an index word, 0 to 1. */
export function wordMatch(q: string, w: string): number {
  if (q === w) return 1;
  if (w.startsWith(q)) return q.length >= 2 ? 0.9 : 0.5;
  // Inside a compound ("ørebetennelse" in "mellomørebetennelse").
  if (q.length >= 4 && w.includes(q)) return q.length >= 6 ? 0.8 : 0.7;
  if (w.length >= 5 && q.startsWith(w)) return 0.65;
  if (q.length >= 5) {
    const max = q.length >= 8 ? 2 : 1;
    // A typo in the whole word, or in the start of a longer word (while typing).
    if (editDistance(q, w, max) <= max) return w.length === q.length ? 0.85 : 0.75;
    if (w.length > q.length && editDistance(q, w.slice(0, q.length), max) <= max) return 0.5;
    // A typo in the last part of a compound ("orebetennelse" in "mellomørebetennelse").
    if (q.length >= 6 && w.length > q.length + 1) {
      if (editDistance(q, w.slice(-q.length), 1) <= 1 || editDistance(q, w.slice(-q.length - 1), 1) <= 1) return 0.65;
    }
  }
  return 0;
}

const FIELD_WEIGHT = { title: 10, syn: 8, inc: 7, icdTerm: 6, icd: 4 } as const;
type Field = keyof typeof FIELD_WEIGHT;
const KIND_BONUS = { d: 3, s: 1.5, p: 0 } as const;

interface Posting {
  code: number;
  weight: number;
  /** Index of the phrase in `phrases`, to show which term matched. */
  phrase: number;
}

export interface IcpcIndex {
  data: IcpcData;
  vocab: Map<string, Posting[]>;
  phrases: { code: number; field: Field; text: string; folded: string }[];
  /** Phrase indexes per code. */
  byCode: number[][];
}

export function buildIndex(data: IcpcData): IcpcIndex {
  const vocab = new Map<string, Posting[]>();
  const phrases: IcpcIndex["phrases"] = [];
  const byCode: number[][] = data.codes.map(() => []);
  data.codes.forEach((c, code) => {
    const add = (field: Field, text: string) => {
      const phrase = phrases.push({ code, field, text, folded: fold(text) }) - 1;
      byCode[code].push(phrase);
      for (const w of new Set(words(text))) {
        const list = vocab.get(w) ?? [];
        list.push({ code, weight: FIELD_WEIGHT[field], phrase });
        vocab.set(w, list);
      }
    };
    add("title", c.t);
    c.syn?.forEach((s) => add("syn", s));
    c.inc?.forEach((s) => add("inc", s));
    c.icdTerms?.forEach(([s]) => add("icdTerm", s));
    if (c.icd?.[1]) add("icd", c.icd[1]);
  });
  return { data, vocab, phrases, byCode };
}

/** A phrase without a trailing "INA"/"IKA" (ikke nærmere angitt / ikke klassifisert annet sted). */
const bare = (folded: string) => folded.replace(/\s+(ina|ika)$/, "");

const CODE_RE = /^([a-z])\s*-?\s*(\d{0,2})$/;

export function search(index: IcpcIndex, query: string, limit = 30): Hit[] {
  const q = fold(query).trim();
  if (!q) return [];
  const { data, vocab, phrases, byCode } = index;

  // A code, or the start of one: "r74", "R 7", "L".
  const cm = q.match(CODE_RE);
  if (cm && (cm[2] || q.length === 1)) {
    const prefix = (cm[1] + cm[2]).toUpperCase();
    const byCode = data.codes
      .filter((c) => c.c.startsWith(prefix))
      .map((code) => ({ code, score: 100 + (code.c === prefix ? 10 : 0) }));
    if (byCode.length) return byCode.slice(0, limit);
  }

  const tokens = [...new Set(words(q))];
  let hits = rank(index, q, tokens, tokens.length >= 3 ? 1 : 0);
  // Nothing found with every word: let words be missing ("brennende vannlating" → vannlating).
  if (hits.length === 0 && tokens.length >= 2) hits = rank(index, q, tokens, tokens.length - 1);
  if (hits.length === 0) {
    // Still nothing: split compound words ("hælspore" → "hael spore").
    const parts = tokens.flatMap((t) => splitCompound(vocab, t));
    if (parts.length > tokens.length) hits = rank(index, q, parts, parts.length - 1);
  }
  return hits.sort((a, b) => b.score - a.score || a.code.c.localeCompare(b.code.c)).slice(0, limit);
}

/** A long word split in two where both parts start some word in the index; else the word itself. */
export function splitCompound(vocab: Map<string, unknown>, t: string): string[] {
  if (t.length < 7) return [t];
  const starts = (part: string) => {
    for (const w of vocab.keys()) if (w.startsWith(part) || (part.length >= 4 && w.includes(part))) return true;
    return false;
  };
  for (let i = t.length - 3; i >= 3; i--) {
    const a = t.slice(0, i);
    const b = t.slice(i);
    if (starts(a) && starts(b)) return [a, b];
  }
  return [t];
}

function rank(index: IcpcIndex, q: string, tokens: string[], allowMissing: number): Hit[] {
  const { data, vocab, phrases, byCode } = index;
  // Per code: the best score for each token, and which phrase gave it.
  const best = new Map<number, { scores: number[]; phrase: number[]; strong: Set<number> }>();
  tokens.forEach((tok, ti) => {
    for (const [w, postings] of vocab) {
      const m = wordMatch(tok, w);
      if (!m) continue;
      for (const p of postings) {
        let e = best.get(p.code);
        if (!e) {
          e = { scores: new Array(tokens.length).fill(0), phrase: new Array(tokens.length).fill(-1), strong: new Set() };
          best.set(p.code, e);
        }
        if (m >= 0.75) e.strong.add(p.phrase);
        const s = m * p.weight;
        if (s > e.scores[ti]) {
          e.scores[ti] = s;
          e.phrase[ti] = p.phrase;
        }
      }
    }
  });

  // Rare words count more than common ones ("søvn" more than "problemer").
  const df = tokens.map((_, ti) => [...best.values()].filter((e) => e.scores[ti] > 0).length);
  const idf = df.map((n) => Math.log(1 + data.codes.length / Math.max(1, n)));
  const idfSum = idf.reduce((a, b) => a + b, 0) || 1;

  const hits: Hit[] = [];
  for (const [ci, e] of best) {
    const missing = e.scores.filter((s) => s === 0).length;
    if (missing > allowMissing || missing === tokens.length) continue;
    const code = data.codes[ci];
    let score = e.scores.reduce((a, s, ti) => a + s * idf[ti], 0) / idfSum - missing * 4;
    // The whole query inside one phrase of this code.
    let via: string | undefined;
    // The whole query as whole words in one phrase (or at the start of a word).
    const phraseRe = new RegExp(`(^|[^a-z0-9])${q.replace(/[^a-z0-9 ]/g, "")}([^a-z0-9]|$)`);
    const startRe = new RegExp(`(^|[^a-z0-9])${q.replace(/[^a-z0-9 ]/g, "")}`);
    const own = byCode[ci].map((i) => phrases[i]);
    const whole =
      own.find((p) => bare(p.folded) === q) ?? own.find((p) => phraseRe.test(p.folded)) ?? own.find((p) => startRe.test(p.folded));
    if (whole) {
      score += (phraseRe.test(whole.folded) ? 4 : 2) + (bare(whole.folded) === q ? 4 : 0);
      const titleHit = own.some((p) => p.field === "title" && startRe.test(p.folded));
      if (whole.field !== "title" && !titleHit) via = whole.text;
    } else {
      const p = e.phrase.find((x) => x >= 0 && phrases[x].field !== "title");
      if (p !== undefined && p >= 0 && !e.phrase.some((x) => x >= 0 && phrases[x].field === "title")) via = phrases[p].text;
    }
    // More terms for this code that match: more likely the right code.
    score += Math.min(6, e.strong.size) * 0.5;
    score += KIND_BONUS[code.k];
    hits.push({ code, score, via });
  }
  return hits;
}
