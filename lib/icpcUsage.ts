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
      lastCopiedAt: typeof row.last_copied_at === "string" ? row.last_copied_at : null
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

/** A new map with the star turned on or off, for updating the screen before the save is done. */
export function withStar(usage: Map<string, IcpcUsage>, code: string, starred: boolean): Map<string, IcpcUsage> {
  const next = new Map(usage);
  const cur = next.get(code) ?? { code, starred: false, copies: 0, lastCopiedAt: null };
  next.set(code, { ...cur, starred });
  return next;
}

/** A new map with one more copy of the code. */
export function withCopy(usage: Map<string, IcpcUsage>, code: string, now = new Date().toISOString()): Map<string, IcpcUsage> {
  const next = new Map(usage);
  const cur = next.get(code) ?? { code, starred: false, copies: 0, lastCopiedAt: null };
  next.set(code, { ...cur, copies: cur.copies + 1, lastCopiedAt: now });
  return next;
}
