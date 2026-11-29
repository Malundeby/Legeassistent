/** Deadlines on to-do items: dates as "YYYY-MM-DD" in local time. */

export type DueLevel = "over" | "idag" | "snart" | "senere";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDueDate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO.exec(v);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

export function toISODate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days from today to the deadline (negative when it has passed). */
export function daysUntil(due: string, today = new Date()): number {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((parse(due).getTime() - t.getTime()) / 86400000);
}

/** Short Norwegian text and urgency for a deadline. */
export function dueInfo(due: string, today = new Date()): { label: string; level: DueLevel; title: string } {
  const n = daysUntil(due, today);
  const date = parse(due);
  const title = `Frist ${date.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`;
  if (n < 0) return { label: n === -1 ? "i går" : `${-n} d over`, level: "over", title };
  if (n === 0) return { label: "i dag", level: "idag", title };
  if (n === 1) return { label: "i morgen", level: "snart", title };
  if (n < 7) return { label: date.toLocaleDateString("nb-NO", { weekday: "short" }).replace(".", ""), level: "snart", title };
  const sameYear = date.getFullYear() === today.getFullYear();
  return {
    label: date.toLocaleDateString("nb-NO", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "2-digit" }) }).replace(".", ""),
    level: "senere",
    title
  };
}

/** Open items with a deadline first (soonest first), then open items without, then done items. */
export function sortByDue<T extends { done: boolean; due?: string }>(items: T[]): T[] {
  const rank = (i: T) => (i.done ? 2 : i.due ? 0 : 1);
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => rank(a.item) - rank(b.item) || (a.item.due && b.item.due && !a.item.done ? a.item.due.localeCompare(b.item.due) : 0) || a.idx - b.idx)
    .map((x) => x.item);
}
