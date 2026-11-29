/**
 * Favourites (star) and copy counts per ICPC-2 code for the signed-in user,
 * stored in public.user_icpc (sql/0017_user_icpc.sql). These helpers are pure
 * so they can be tested; the Supabase calls are in app/utils/icpcUsageStore.ts.
 */

export interface IcpcUsage {
  code: string;
  starred: boolean;
  copies: number;
  lastCopiedAt: string | null;
  /** Favourite group, e.g. "Luftveier". */
  group: string | null;
}

export const MAX_GROUP = 40;

/** A group name as stored: trimmed, single spaces, at most 40 characters, or null. */
export function cleanGroup(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const g = v.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP).trim();
  return g || null;
}

export const TOP_USED = 10;
const CODE = /^[A-Z][0-9]{2}$/;

export const isIcpcCode = (c: unknown): c is string => typeof c === "string" && CODE.test(c);

/** Rows from the database, checked and turned into a map by code. */
export function cleanUsage(rows: unknown): Map<string, IcpcUsage> {
  const out = new Map<string, IcpcUsage>();
  if (!Array.isArray(rows)) return out;
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const row = r as Record<string, unknown>;
    if (!isIcpcCode(row.code)) continue;
    const copies = typeof row.copies === "number" && Number.isFinite(row.copies) ? Math.max(0, Math.floor(row.copies)) : 0;
    out.set(row.code, {
      code: row.code,
      starred: row.starred === true,
      copies,
      lastCopiedAt: typeof row.last_copied_at === "string" ? row.last_copied_at : null,
      group: cleanGroup(row.grp)
    });
  }
  return out;
}

/** Starred codes in code order (A01, A02 … Z29). */
export function favorites(usage: Map<string, IcpcUsage>): string[] {
  return [...usage.values()]
    .filter((u) => u.starred)
    .map((u) => u.code)
    .sort();
}

/** The most copied codes, most copies first, then the most recently copied. */
export function topUsed(usage: Map<string, IcpcUsage>, n = TOP_USED): IcpcUsage[] {
  return [...usage.values()]
    .filter((u) => u.copies > 0)
    .sort((a, b) => b.copies - a.copies || (b.lastCopiedAt ?? "").localeCompare(a.lastCopiedAt ?? "") || a.code.localeCompare(b.code))
    .slice(0, n);
}

const blank = (code: string): IcpcUsage => ({ code, starred: false, copies: 0, lastCopiedAt: null, group: null });

/** A new map with the star turned on or off, for updating the screen before the save is done. */
export function withStar(usage: Map<string, IcpcUsage>, code: string, starred: boolean): Map<string, IcpcUsage> {
  const next = new Map(usage);
  const cur = next.get(code) ?? blank(code);
  next.set(code, { ...cur, starred });
  return next;
}

/** A new map with one more copy of the code. */
export function withCopy(usage: Map<string, IcpcUsage>, code: string, now = new Date().toISOString()): Map<string, IcpcUsage> {
  const next = new Map(usage);
  const cur = next.get(code) ?? blank(code);
  next.set(code, { ...cur, copies: cur.copies + 1, lastCopiedAt: now });
  return next;
}

export interface FavoriteGroup {
  /** null = codes without a group. */
  name: string | null;
  codes: string[];
}

/** Starred codes by group: named groups in alphabetical order, then the codes without a group. */
export function favoriteGroups(usage: Map<string, IcpcUsage>): FavoriteGroup[] {
  const map = new Map<string | null, string[]>();
  for (const u of usage.values()) {
    if (!u.starred) continue;
    const list = map.get(u.group) ?? [];
    list.push(u.code);
    map.set(u.group, list);
  }
  const named = [...map.keys()]
    .filter((k): k is string => k !== null)
    .sort((a, b) => a.localeCompare(b, "nb"))
    .map((name) => ({ name, codes: map.get(name)!.sort() }));
  const rest = map.get(null);
  return rest ? [...named, { name: null, codes: rest.sort() }] : named;
}

/** Names of the groups in use by starred codes, alphabetical. */
export function groupNames(usage: Map<string, IcpcUsage>): string[] {
  return favoriteGroups(usage)
    .map((g) => g.name)
    .filter((n): n is string => n !== null);
}

/** A new map with the code in `group` (null = no group). Putting a code in a group also stars it. */
export function withGroup(usage: Map<string, IcpcUsage>, code: string, group: string | null): Map<string, IcpcUsage> {
  const next = new Map(usage);
  const cur = next.get(code) ?? blank(code);
  next.set(code, { ...cur, starred: true, group: cleanGroup(group) });
  return next;
}

/** A new map with every code in group `from` moved to `to` (null = no group). */
export function withRenamedGroup(usage: Map<string, IcpcUsage>, from: string, to: string | null): Map<string, IcpcUsage> {
  const target = cleanGroup(to);
  const next = new Map(usage);
  for (const [code, u] of next) if (u.group === from) next.set(code, { ...u, group: target });
  return next;
}

/** A new map with every copy count set to zero; stars and groups stay. */
export function withoutCopies(usage: Map<string, IcpcUsage>): Map<string, IcpcUsage> {
  const next = new Map<string, IcpcUsage>();
  for (const [code, u] of usage) next.set(code, { ...u, copies: 0, lastCopiedAt: null });
  return next;
}
