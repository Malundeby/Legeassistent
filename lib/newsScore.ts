/**
 * Scores news items by how relevant they are for a fastlege (GP in Norway).
 * Plain rules, no AI: the source, words in the title (and, weaker, the
 * summary) and how old the item is. Used to suggest items in the admin panel,
 * where a person decides what is published.
 */
import type { FeedItem } from "@/lib/feeds";

export type NewsCategory =
  | "Legemiddelsikkerhet"
  | "Retningslinje"
  | "Regelverk og takster"
  | "Smitte og vaksine"
  | "Allmennpraksis"
  | "Klinisk forskning"
  | "Annet";

export interface ScoredItem extends FeedItem {
  source: string;
  feedId: string;
  /** 0 to 100. */
  score: number;
  category: NewsCategory;
  /** Short reasons, positive first, for the admin to see why. */
  reasons: string[];
}

/** Items at or above this score are suggested; the rest are listed further down. */
export const SUGGEST_AT = 50;

const BASE = 30;

/** How much each source starts with: Norwegian authorities and journals first. */
export const SOURCE_WEIGHT: Record<string, number> = {
  hdir: 12,
  fhi: 10,
  tidsskriftet: 8,
  ema: 6,
  medscape: 4,
  jama: 2,
  ecdc: 2,
  bmj: 0,
  nejm: 0,
  lancet: 0,
  fda: 0,
  sykepleien: -5
};

interface Rule {
  re: RegExp;
  points: number;
  reason: string;
  category?: NewsCategory;
}

// Patterns are tested on lower case text. Norwegian words are stems, so they
// also match compounds and inflections (vaksine, influensavaksinen).
const POSITIVE: Rule[] = [
  { re: /fastleg|allmennleg|allmennpraksis|allmennmedisin|general practi|primary care|legevakt|kommunehelse/, points: 22, reason: "Allmennpraksis", category: "Allmennpraksis" },
  { re: /sikkerhetsinformasjon|bivirkning|\bprac\b|pharmacovigilance|safety (signal|communication|review)|tilbakekall|\brecall|leveringssvikt|legemiddelmangel|\bshortage|\bdhpc\b|kontraindik|interaksjon/, points: 22, reason: "Legemiddelsikkerhet", category: "Legemiddelsikkerhet" },
  { re: /retningslin|veileder|faglige? anbefaling|nasjonal(e)? faglig|guideline|\bnice\b|pakkeforløp|pasientforløp/, points: 20, reason: "Retningslinje", category: "Retningslinje" },
  { re: /\btakst|normaltariff|\bhelfo\b|egenandel|eigendel|sykmeld|legeerklæring|\battest|førerkort|taushetsplikt|avvergingsplikt|forskrift|reseptformidler|e-resept|kjernejournal|blå resept|refusjon/, points: 18, reason: "Regelverk eller takster", category: "Regelverk og takster" },
  { re: /vaksin|vaccin|immunis|influensa|influenza|covid|korona|rs-virus|\brsv\b|meslinger|measles|kikhoste|pertussis|utbrudd|outbreak|antibiotik|antibiotic|antimikrob|resistens|resistan|smittevern/, points: 14, reason: "Smitte eller vaksine", category: "Smitte og vaksine" },
  { re: /legemidd|resept|\bchmp\b|recommended for approval|approves?\b|godkjen|anbefal|recommendation/, points: 8, reason: "Legemiddel eller anbefaling", category: "Legemiddelsikkerhet" },
  { re: /screening|livmorhals|mammografi|tarmscreening|\bfit\b|faecal|fecal/, points: 10, reason: "Screening", category: "Allmennpraksis" },
  { re: /randomi[sz]e|meta-?analy|systematic review|systematisk oversikt|cochrane|phase 3|fase 3/, points: 8, reason: "Sterk evidens", category: "Klinisk forskning" },
  { re: /\bnorge\b|\bnorsk|\bnorwegian|\bnorway|nasjonal/, points: 5, reason: "Norsk" }
];

/** Conditions a fastlege meets every week. Counted at most twice. */
const COMMON: [RegExp, string][] = [
  [/hypertens|blodtrykk|blood[- ]pressure|\bbp lowering/, "blodtrykk"],
  [/diabetes|\bhba1c/, "diabetes"],
  [/astma|asthma|\bkols\b|\bcopd\b/, "astma eller KOLS"],
  [/depresj|depress|\bangst|anxiety|psykisk helse|mental health|selvmord|suicid/, "psykisk helse"],
  [/demens|dementia|alzheimer/, "demens"],
  [/atrieflimmer|atrial fibrillation|hjertesvikt|heart failure|statin|kolesterol|cholesterol|antikoag|anticoag/, "hjerte og kar"],
  [/opioid|\brus(middel)?|alkohol|alcohol|overdose/, "rus"],
  [/\badhd\b/, "ADHD"],
  [/overvekt|fedme|obesity|glp-1|semaglutid|tirzepatid|weight loss/, "overvekt"],
  [/low back pain|ryggsmert|rygg|muskel|artros|osteoarthritis/, "muskel og skjelett"],
  [/urinveisinf|\buti\b|otitt|otitis|sinusitt|halsbetennelse|pneumoni|pneumonia/, "vanlige infeksjoner"],
  [/eksem|eczema|psoriasis|akne|\bacne/, "hud"],
  [/gravid|pregnan|barsel|svangerskap|postpartum/, "svangerskap"],
  [/nyresvikt|\bckd\b|kidney disease/, "nyre"],
  [/skrøpelig|frailty|\beldre\b|older adults|polyfarmasi|polypharmacy/, "eldre"],
  [/søvn|insomni|sleep/, "søvn"],
  [/\bbarn\b|children|paediatric|pediatric/, "barn"]
];

const NEGATIVE: Rule[] = [
  { re: /minneord|nekrolog|obituar|in memoriam/, points: -45, reason: "Minneord" },
  { re: /to the editor|in reply|—reply|\breply$|^re: |dear editor|agreement: i agree|leserbrev/, points: -35, reason: "Leserbrev" },
  { re: /podcast|webinar|disputas|ph\.d|\bpriser\b|prisvinn|omdømme|arendalsuka|divisjonsdirektør|styret til|konferanse|conference|escaide|workshop|speech|\bcvmp\b|veterinary/, points: -35, reason: "Ikke faglig nyhet" },
  { re: /sykepleierstudent|sykepleiermangel|sykepleierpensjon|særaldersgrense|pensjon|\blønn|streik|\bnsf\b/, points: -25, reason: "Arbeidsliv for sykepleiere" },
  { re: /\bmice\b|\bmouse\b|murine|\brats?\b|in vitro|cell line|car[- ]t\b|phase 1|fase 1|proof of concept|gene editing/, points: -20, reason: "Tidlig forskning" },
  { re: /^case \d|clinical rounds|narrative medicine|\bessay|image challenge/, points: -15, reason: "Kasuistikk eller essay" },
  { re: /intensivavd|intensivpas|intensive care|critical care|\bicu\b|cardiogenic shock|operating room|operasjon|perioperativ|kirurg|surgery|transplant|catheter|kateter|dialysis|thrombolysis|implantation|deep-brain/, points: -12, reason: "Sykehusmedisin" },
  { re: /\bu\.s\.|\bin the us\b|\bus (deaths|hospitals|states)|pennsylvania|medicare|medicaid|roe v\. wade|\bhhs\b|nhs england/, points: -8, reason: "Utenlandsk helsesystem" }
];

const commonCap = 2;
const commonPoints = 10;

/** Points for age: full for three days, then down to minus 20 after a month. */
export function agePoints(date: string | undefined, now = Date.now()): number {
  if (!date) return -5;
  const days = (now - Date.parse(date)) / 86_400_000;
  if (!Number.isFinite(days) || days <= 3) return 0;
  return -Math.min(20, Math.round((days - 3) * 0.75));
}

export function scoreItem(item: FeedItem & { source: string; feedId: string }, now = Date.now()): ScoredItem {
  const title = item.title.toLowerCase();
  const summary = (item.summary ?? "").toLowerCase();
  let score = BASE + (SOURCE_WEIGHT[item.feedId] ?? 0);
  const plus: string[] = [];
  const minus: string[] = [];
  let best: { points: number; category: NewsCategory } | null = null;

  for (const r of POSITIVE) {
    // A word in the title counts fully, one only in the summary counts half.
    const points = r.re.test(title) ? r.points : r.re.test(summary) ? Math.round(r.points / 2) : 0;
    if (!points) continue;
    score += points;
    plus.push(r.reason);
    if (r.category && (!best || points > best.points)) best = { points, category: r.category };
  }

  const hits = COMMON.filter(([re]) => re.test(title) || re.test(summary)).slice(0, commonCap);
  for (const [re, name] of hits) {
    score += re.test(title) ? commonPoints : Math.round(commonPoints / 2);
    plus.push(`Vanlig i praksis: ${name}`);
  }
  if (hits.length && !best) best = { points: commonPoints, category: "Allmennpraksis" };

  for (const r of NEGATIVE) {
    if (r.re.test(title) || ((r.points <= -35 || r.reason === "Utenlandsk helsesystem") && r.re.test(summary))) {
      score += r.points;
      minus.push(r.reason);
    }
  }

  const age = agePoints(item.date, now);
  score += age;
  if (age <= -10) minus.push("Eldre sak");

  return {
    ...item,
    score: Math.max(0, Math.min(100, Math.round(score))),
    category: best?.category ?? "Annet",
    reasons: [...plus, ...minus]
  };
}

/** Key for spotting the same story twice: lower case letters and digits only. */
export const titleKey = (t: string) =>
  t
    .toLowerCase()
    .replace(/^\[[^\]]*\]\s*/, "")
    .replace(/[^a-z0-9æøå]+/g, " ")
    .trim();

/**
 * Scores all items, drops duplicates (same link or same title, the higher
 * score is kept) and sorts best first.
 */
export function rankNews(items: (FeedItem & { source: string; feedId: string })[], now = Date.now()): ScoredItem[] {
  const byKey = new Map<string, ScoredItem>();
  const seenLinks = new Set<string>();
  for (const it of items) {
    if (seenLinks.has(it.link)) continue;
    seenLinks.add(it.link);
    const s = scoreItem(it, now);
    const key = titleKey(s.title);
    const prev = byKey.get(key);
    if (!prev || s.score > prev.score) byKey.set(key, s);
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score || (b.date ?? "").localeCompare(a.date ?? ""));
}
