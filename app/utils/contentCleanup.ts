import type { ContentItemRow } from "./contentItems";

/** Kalkulatorer som ligger to ganger i innholdslista: ekstra slug → den som skal vises. */
export const duplicateTools: Record<string, string> = {
  "ccs-angina": "ccs",
  "act-asthma": "act",
  "cat-copd": "cat"
};

export const SUKK_URL = "https://media.legehandboka.no/siteassets/pdf/skjema-og-kalkulatorer/sukk-s-sporreskjema-nel-pdf";

/** Fjerner doble kalkulatorer og bytter søkelenken for SUKK-S med selve skjemaet. */
export function cleanContentRows(rows: ContentItemRow[]): ContentItemRow[] {
  const slugs = new Set(rows.map((r) => r.slug));
  return rows
    .filter((r) => !(duplicateTools[r.slug] && slugs.has(duplicateTools[r.slug])))
    .map((r) => (r.url?.startsWith("https://www.google.com/search?q=SUKK") ? { ...r, url: SUKK_URL } : r));
}
