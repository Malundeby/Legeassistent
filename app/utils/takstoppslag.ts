import { GROUPS, MODE_CODES, SETTING_GROUPS, TAKSTER, type Takst } from "./takstkartotek";

/**
 * Lookup logic for the Takster page: search, readable repetition rules,
 * invalid combinations and the sum of a set of takster. No React here.
 */

export type Setting = "fastlege" | "legevakt" | "nav" | "spk" | "npe" | "vaksine" | "alle" | "andre";
export type Time = "dag" | "kveld" | "alle";

export const TAKST_BY_CODE = new Map(TAKSTER.map((t) => [t.code, t]));
const BY_LOWER_CODE = new Map(TAKSTER.map((t) => [t.code.toLowerCase(), t]));
const GROUP_NAME = new Map(GROUPS.map((g) => [g.id, g.name]));

export const hasTime = (setting: Setting) => setting === "fastlege" || setting === "legevakt";

/** The codes that belong to a filter. */
export function codesFor(setting: Setting, time: Time): Set<string> {
  if (setting === "andre") return new Set();
  if (setting === "alle") return new Set(TAKSTER.map((t) => t.code));
  const group = SETTING_GROUPS[setting];
  if (group) return new Set(TAKSTER.filter((t) => t.group === group).map((t) => t.code));
  const dag = MODE_CODES[`${setting}_dag`] ?? [];
  const kveld = MODE_CODES[`${setting}_kveld`] ?? [];
  return new Set(time === "dag" ? dag : time === "kveld" ? kveld : [...dag, ...kveld]);
}

/* ---------- Amounts ---------- */

export function kr(n: number | null): string {
  if (n === null) return "–";
  const digits = Number.isInteger(n) ? 0 : 2;
  return n.toLocaleString("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * Programme vaccines have no "honorar" in the tariff: the first amount is what
 * the patient pays, and the refund comes in addition.
 */
export function amounts(t: Takst): { honorar: number | null; refusjon: number | null; egenandel: number | null } {
  if (t.group === "programvaksine") return { honorar: null, refusjon: t.r, egenandel: t.h };
  return { honorar: t.h, refusjon: t.r, egenandel: t.e };
}

/* ---------- Repetition ---------- */

/** How many times the takst can be used in total, and how much a repetition pays. */
export function repetition(t: Takst): { max: number; factor: number; text: string } {
  const rep = t.rep;
  if (rep === null) return { max: 1, factor: 1, text: "" };
  if (rep === "0") return { max: 1, factor: 1, text: "Ikke rep." };
  if (rep === "rep.") return { max: Infinity, factor: 1, text: "Kan rep." };
  const percent = /^rep (\d+)%$/.exec(rep);
  if (percent) return { max: Infinity, factor: Number(percent[1]) / 100, text: `Rep. ${percent[1]} %` };
  const times = Number(rep);
  if (!Number.isInteger(times)) return { max: 1, factor: 1, text: rep };
  return { max: times + 1, factor: 1, text: `Rep. maks ${times}` };
}

/* ---------- Invalid combinations ---------- */

export type Combination =
  | { kind: "none" }
  | { kind: "all" }
  /** Cannot be combined with these. */
  | { kind: "list"; codes: string[] }
  /** Can only be combined with these. */
  | { kind: "only"; codes: string[] };

const splitCodes = (s: string) => [...new Set(s.split(/[,\s]+/).map((c) => c.replace(/\.$/, "")).filter(Boolean))];

const combinationCache = new Map<string, Combination>();

export function combination(t: Takst): Combination {
  const cached = combinationCache.get(t.code);
  if (cached) return cached;
  const inv = t.inv.trim();
  let result: Combination;
  if (!inv || /^ingen\.?$/i.test(inv)) result = { kind: "none" };
  else if (/^alle\.?$/i.test(inv)) result = { kind: "all" };
  else {
    const except = /^alle unntatt:?\s*/i.exec(inv);
    result = except
      ? { kind: "only", codes: splitCodes(inv.slice(except[0].length)) }
      : { kind: "list", codes: splitCodes(inv) };
  }
  combinationCache.set(t.code, result);
  return result;
}

function blocks(a: Takst, b: Takst): boolean {
  const c = combination(a);
  if (c.kind === "none") return false;
  if (c.kind === "all") return true;
  return c.kind === "list" ? c.codes.includes(b.code) : !c.codes.includes(b.code);
}

/** True if at least one of the two takster lists the other as invalid. */
export function conflicts(a: Takst, b: Takst): boolean {
  return a.code !== b.code && (blocks(a, b) || blocks(b, a));
}

export function conflictPairs(codes: string[]): [string, string][] {
  const pairs: [string, string][] = [];
  const list = codes.map((c) => TAKST_BY_CODE.get(c)).filter((t): t is Takst => Boolean(t));
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => conflicts(a, b) && pairs.push([a.code, b.code])));
  return pairs;
}

/* ---------- Sum ---------- */

export interface Line {
  code: string;
  count: number;
}

export function total(lines: Line[]): { honorar: number; refusjon: number; egenandel: number } {
  const sum = { honorar: 0, refusjon: 0, egenandel: 0 };
  for (const { code, count } of lines) {
    const t = TAKST_BY_CODE.get(code);
    if (!t || count < 1) continue;
    const units = 1 + (count - 1) * repetition(t).factor;
    const a = amounts(t);
    sum.refusjon += (a.refusjon ?? 0) * units;
    sum.egenandel += (a.egenandel ?? 0) * units;
    sum.honorar += (a.honorar ?? (a.refusjon ?? 0) + (a.egenandel ?? 0)) * units;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return { honorar: round(sum.honorar), refusjon: round(sum.refusjon), egenandel: round(sum.egenandel) };
}

/* ---------- Search ---------- */

/** Everyday words that the tariff text doesn't use itself. */
const SYNONYMS: [codes: RegExp, words: string][] = [
  [/^(2as|2at|2av|2aft|2afv|2aks|2akt|2akv|2dds)$/, "ekonsultasjon e-konsultasjon"],
  [/^11/, "hjemmebesøk"],
  [/^217/, "gravid graviditet"],
  [/^(2cd|2cdd|2cdl|2ck|11cd|11ck)$/, "tidstakst langtid"],
  [/^(2dd|2dds|2dk|11dd|11dk)$/, "spesialisttillegg"],
  [/^701a$/, "blodprøve blodprøver"],
  [/^708a$/, "blodsukker"],
  [/^709$/, "hba1c langtidsblodsukker"],
  [/^712$/, "acr mikroalbuminuri"],
  [/^(612a|612b)$/, "pårørendesamtale"],
  [/^(14|14d)$/, "ansvarsgruppe"],
  [/^L36/, "nav møte"],
  [/^706k$/, "strep halsprøve"],
  [/^617$/, "madrs audit moca mmse gad phq"],
  [/^2ld$/, "lmg"],
  [/^H1$/, "blå resept refusjonssøknad"]
];

export const normalize = (s: string) => s.toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();

const words = (s: string) => normalize(s).split(/[^\p{L}\p{N}-]+/u).filter(Boolean);

const INDEX = TAKSTER.map((t, order) => ({
  t,
  order,
  code: t.code.toLowerCase(),
  name: normalize(t.name),
  nameWords: words(t.name),
  extraWords: words(`${GROUP_NAME.get(t.group) ?? ""} ${SYNONYMS.filter(([re]) => re.test(t.code)).map(([, w]) => w).join(" ")}`),
  textWords: [...new Set(words(t.ord))]
}));

function tokenScore(entry: (typeof INDEX)[number], token: string): number {
  if (entry.code === token) return 100;
  if (entry.code.startsWith(token)) return 80;
  if (entry.nameWords.some((w) => w.startsWith(token))) return 60;
  if (entry.extraWords.some((w) => w.startsWith(token))) return 50;
  // Norwegian compounds: "konsultasjon" should find "samkonsultasjon".
  if (token.length >= 3 && entry.name.includes(token)) return 40;
  if (token.length >= 3 && entry.textWords.some((w) => w.startsWith(token))) return 20;
  if (token.length >= 4 && entry.textWords.some((w) => w.includes(token))) return 10;
  return 0;
}

/**
 * Searches all takster, whatever filter is chosen, best hit first. Takster in
 * the filter (`preferred`) come first among equally good hits. A list of codes
 * ("2ad 2dd 701a") gives exactly those.
 */
export function searchTakster(query: string, preferred: Set<string> = new Set()): Takst[] {
  const tokens = normalize(query).split(/[\s,+]+/).filter(Boolean);
  if (tokens.length === 0) return [];
  if (tokens.length > 1) {
    const exact = tokens.map((token) => BY_LOWER_CODE.get(token));
    if (exact.every((t): t is Takst => Boolean(t))) return [...new Set(exact)];
  }
  return INDEX.map((entry) => {
    const scores = tokens.map((token) => tokenScore(entry, token));
    const score = scores.includes(0) ? 0 : scores.reduce((a, b) => a + b, 0) / scores.length;
    return { entry, score: score && score + (preferred.has(entry.t.code) ? 8 : 0) };
  })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.order - b.entry.order)
    .map((r) => r.entry.t);
}

/* ---------- Shortcuts shown until the user picks favourites ---------- */

const SHORTCUTS: Record<string, string[]> = {
  fastlege_dag: ["2ad", "2dd", "2cd", "2cdd", "2as", "2at", "1bd", "701a", "100", "105", "615", "L1"],
  fastlege_kveld: ["2aft", "2afv", "2as", "2ak", "11ak", "11ck"],
  legevakt_dag: ["2ad", "2cdl", "2dd", "1ad", "1bd", "11ad", "11cd", "701a", "100", "105"],
  legevakt_kveld: ["2ak", "2ck", "2dk", "1ak", "1bk", "2akt", "11ak", "11ck", "701a", "100", "105"]
};

export function shortcutsFor(setting: Setting, time: Time): string[] {
  return SHORTCUTS[`${setting}_${time === "alle" ? "dag" : time}`] ?? [];
}
