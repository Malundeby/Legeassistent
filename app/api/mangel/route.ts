import { NextResponse } from "next/server";
import { DMP_FULL, DMP_OVERVIEW, extractTable, parseShortages, type ShortageData } from "@/lib/drugShortage";

/**
 * Active drug shortages for people, read from DMP's shortage overview pages
 * (fixed addresses, no input from the user). DMP updates the list on
 * weekdays, so the answer is kept for three hours.
 */

export const runtime = "nodejs";

const UA = "Legeassistent/1.0 (+https://legeassistent.no)";
const TTL = 3 * 60 * 60 * 1000;
let memo: { at: number; data: ShortageData } | null = null;

async function loadPage(url: string): Promise<ShortageData | null> {
  const res = await fetch(url, {
    headers: { Accept: "text/html", "User-Agent": UA },
    signal: AbortSignal.timeout(20000),
    cache: "no-store"
  });
  if (!res.ok) return null;
  const table = extractTable(await res.text());
  if (!table) return null;
  const data = parseShortages(table);
  return data.items.length > 0 ? data : null;
}

export async function GET() {
  if (!memo || Date.now() - memo.at > TTL) {
    try {
      // The veterinary page has the same rows plus ATC and type, which tell medicines for animals apart.
      const data = (await loadPage(DMP_FULL).catch(() => null)) ?? (await loadPage(DMP_OVERVIEW));
      if (data) memo = { at: Date.now(), data };
    } catch {
      /* keep the last good answer */
    }
  }
  if (!memo) return NextResponse.json({ error: "Fikk ikke hentet mangellisten fra DMP." }, { status: 502 });
  return NextResponse.json(memo.data, {
    headers: { "Cache-Control": "public, s-maxage=10800, stale-while-revalidate=86400" }
  });
}
