/**
 * Drug shortages (legemiddelmangel) from DMP for the Mangel widget on Lenker.
 * DMP has no API, but its shortage overview pages carry the whole table as
 * JSON in a hidden input (id="excelData"), one array per column. The page for
 * veterinary medicines has the same rows with more columns (ATC, type,
 * varenummer, årsak), so the route reads that one first. Pure helpers here;
 * the fetching is in app/api/mangel/route.ts.
 */

export const DMP_OVERVIEW =
  "https://www.dmp.no/forsyningssikkerhet/legemiddelmangel/oversikt-over-legemiddelmangel---for-pasienter-og-helsepersonell";
export const DMP_FULL = "https://www.dmp.no/veterinermedisin/mangel-pa-veterinere-legemidler";

export interface Shortage {
  /** Full name with strength and pack, as DMP writes it. */
  name: string;
  /** The name up to the strength, for grouping packs of one product. */
  product: string;
  substance: string;
  atc: string;
  reason: string;
  /** YYYY-MM-DD. */
  from: string;
  to: string;
  /** DMP's measure, e.g. "Behandling med annet virkestoff bør vurderes". */
  action: string;
  status: "Pågående" | "Kommende";
  /** DMP news page about the shortage, when there is one. */
  link?: string;
}

export interface ShortageData {
  /** Date the status column is valid for, YYYY-MM-DD. */
  asOf: string | null;
  items: Shortage[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return m;
      const c = String.fromCodePoint(n);
      return c === "\u00a0" ? " " : c;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** The column arrays from a DMP page, or null when the page has no table. */
export function extractTable(html: string): Record<string, unknown[]> | null {
  const m = /id="excelData"\s+value="([^"]*)"/.exec(html);
  if (!m) return null;
  try {
    const data = JSON.parse(decodeEntities(m[1]));
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return data as Record<string, unknown[]>;
  } catch {
    return null;
  }
}

/** "26.11.2026 00:00:00" → "2026-11-26". */
export function norDate(s: unknown): string {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(String(s ?? "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

/** "Rasjonering av jodtabletter" pages are stored as "url;linkObject;title". Only dmp.no links are kept. */
function dmpLink(s: unknown): string | undefined {
  const url = String(s ?? "").split(";")[0].trim();
  return /^https:\/\/www\.dmp\.no\/[^\s"<>]*$/.test(url) ? url : undefined;
}

export function productName(name: string): string {
  // The product name ends at the strength, a comma or the double space DMP puts before the form.
  const cut = name.search(/\s\d|\s{2}|,/);
  return (cut > 0 ? name.slice(0, cut) : name).replace(/\s+/g, " ").trim();
}

const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Active shortages of medicines for people, from DMP's column arrays. */
export function parseShortages(table: Record<string, unknown[]>): ShortageData {
  const col = (name: string) => table[name] ?? [];
  const statusKey = Object.keys(table).find((k) => k.startsWith("Status"));
  const asOf = statusKey ? norDate(statusKey.replace(/^Status\s*pr\.?\s*/i, "")) || null : null;
  const names = col("Legemiddelnavn");
  const status = statusKey ? table[statusKey] : [];
  const items: Shortage[] = [];
  for (let i = 0; i < names.length; i++) {
    const st = String(status[i] ?? "").trim();
    if (st !== "Pågående" && st !== "Kommende") continue;
    const name = clip(names[i], 200);
    const atc = clip(col("ATC-kode")[i], 10).toUpperCase();
    const type = clip(col("Type legemiddel")[i], 60).toLowerCase();
    if (!name || type.includes("dyr") || atc.startsWith("Q") || /\bvet\b/i.test(name)) continue;
    const link = dmpLink(col("Informasjon på nettside")[i]);
    items.push({
      name,
      product: productName(name),
      substance: clip(col("Virkestoff(er)")[i], 200),
      atc,
      reason: clip(col("Årsak")[i], 120),
      from: norDate(col("Mangelperiode fra")[i]),
      to: norDate(col("Mangelperiode til")[i]),
      action: clip(col("Informasjon/tiltak")[i], 300),
      status: st,
      ...(link ? { link } : {})
    });
  }
  return { asOf, items };
}

/** DMP says the doctor should consider another active substance: the only shortages that need the doctor. */
export const needsNewChoice = (s: Shortage) => /annet virkestoff/i.test(s.action);

export interface ShortageGroup {
  product: string;
  substance: string;
  /** Latest expected end among the packs. */
  to: string;
  packs: Shortage[];
  link?: string;
}

/** Packs of the same product together, the ones ending last first. */
export function groupByProduct(items: Shortage[]): ShortageGroup[] {
  const map = new Map<string, ShortageGroup>();
  for (const s of items) {
    const key = s.product.toLowerCase();
    const g = map.get(key) ?? { product: s.product, substance: s.substance, to: "", packs: [] };
    g.packs.push(s);
    if (s.to > g.to) g.to = s.to;
    g.link ??= s.link;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.product.localeCompare(b.product, "nb"));
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/x/g, "ks")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");

/** Every word must be in the name, substance or ATC code. DMP writes "ks" for "x", so both spellings match. */
export function searchShortages(items: Shortage[], q: string, max = 12): Shortage[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return items.filter((s) => {
    const hay = fold(`${s.name} ${s.substance} ${s.atc}`);
    return words.every((w) => hay.includes(w));
  }).slice(0, max);
}

/** "2026-12-31" → "31.12.26". */
export function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1].slice(2)}` : "";
}
