/**
 * Data for the Widgets tab: infection numbers from FHI, air quality from MET
 * and pollen from Open-Meteo. Pure helpers here, so the route and the tests
 * share them; the fetching is in app/api/helse/route.ts.
 */

export interface Place {
  name: string;
  lat: number;
  lon: number;
}

export const PLACES: Place[] = [
  { name: "Oslo", lat: 59.91, lon: 10.75 },
  { name: "Bergen", lat: 60.39, lon: 5.32 },
  { name: "Trondheim", lat: 63.43, lon: 10.4 },
  { name: "Stavanger", lat: 58.97, lon: 5.73 },
  { name: "Kristiansand", lat: 58.15, lon: 8.0 },
  { name: "Drammen", lat: 59.74, lon: 10.2 },
  { name: "Fredrikstad", lat: 59.22, lon: 10.93 },
  { name: "Lillehammer", lat: 61.11, lon: 10.46 },
  { name: "Hamar", lat: 60.79, lon: 11.07 },
  { name: "Ålesund", lat: 62.47, lon: 6.15 },
  { name: "Bodø", lat: 67.28, lon: 14.4 },
  { name: "Tromsø", lat: 69.65, lon: 18.96 }
];

/** Coordinates inside mainland Norway (with a margin), rounded to about 1 km. */
export function cleanCoords(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  const a = Number(lat);
  const o = Number(lon);
  if (!Number.isFinite(a) || !Number.isFinite(o)) return null;
  if (a < 57.5 || a > 71.5 || o < 4 || o > 31.5) return null;
  return { lat: Math.round(a * 100) / 100, lon: Math.round(o * 100) / 100 };
}

/* ---------- FHI (json-stat2) ---------- */

interface JsonStat {
  id: string[];
  size: number[];
  value: (number | null)[];
  dimension: Record<string, { category: { index: Record<string, number> | string[] } }>;
}

/** Reads one value from a json-stat2 dataset by category codes. */
export function statValue(ds: JsonStat, pick: Record<string, string>): number | null {
  let pos = 0;
  let stride = 1;
  for (let i = ds.id.length - 1; i >= 0; i--) {
    const dim = ds.id[i];
    const index = ds.dimension[dim]?.category.index;
    let k = 0;
    if (pick[dim] !== undefined) {
      k = Array.isArray(index) ? index.indexOf(pick[dim]) : index?.[pick[dim]] ?? -1;
      if (k < 0) return null;
    }
    pos += k * stride;
    stride *= ds.size[i];
  }
  const v = ds.value[pos];
  return typeof v === "number" ? v : null;
}

export interface WeekPoint {
  week: string;
  detections: number | null;
  tests: number | null;
  rate: number | null;
}

export function weekSeries(ds: JsonStat, weeks: string[]): WeekPoint[] {
  return weeks.map((week) => ({
    week,
    detections: statValue(ds, { dateusedforstatistics: week, MEASURE_TYPE: "Detections" }),
    tests: statValue(ds, { dateusedforstatistics: week, MEASURE_TYPE: "Tests" }),
    rate: statValue(ds, { dateusedforstatistics: week, MEASURE_TYPE: "pos_rate" })
  }));
}

/** FHI table 733 (Oversikt luftveisagens): agent codes and plain Norwegian names. */
export const RESP_AGENTS: { code: string; label: string }[] = [
  { code: "Influensavirus A", label: "Influensa A" },
  { code: "Influensavirus B", label: "Influensa B" },
  { code: "SARS-CoV-2", label: "Covid 19" },
  { code: "RS-virus", label: "RS virus" },
  { code: "Rhinovirus", label: "Rhinovirus" },
  { code: "Metapneumovirus", label: "Metapneumovirus" },
  { code: "Parainfluensavirus", label: "Parainfluensavirus" },
  { code: "Adenovirus", label: "Adenovirus" },
  { code: "Mycoplasma pneumoniae", label: "Mycoplasma" },
  { code: "Bordetella pertussis", label: "Kikhoste" },
  { code: "Chlamydia pneumoniae", label: "Chlamydia pneumoniae" }
];

export const RESP_REGIONS: { code: string; label: string }[] = [
  { code: "0", label: "Hele landet" },
  { code: "03", label: "Oslo" },
  { code: "31", label: "Østfold" },
  { code: "32", label: "Akershus" },
  { code: "33", label: "Buskerud" },
  { code: "34", label: "Innlandet" },
  { code: "39", label: "Vestfold" },
  { code: "40", label: "Telemark" },
  { code: "42", label: "Agder" },
  { code: "11", label: "Rogaland" },
  { code: "46", label: "Vestland" },
  { code: "15", label: "Møre og Romsdal" },
  { code: "50", label: "Trøndelag" },
  { code: "18", label: "Nordland" },
  { code: "55", label: "Troms" },
  { code: "56", label: "Finnmark" }
];

export const RESP_WEEK_DIM = "xPrøveåruke";

/** Series for one agent from table 733. */
export function agentSeries(ds: JsonStat, agent: string, weeks: string[]): WeekPoint[] {
  return weeks.map((week) => {
    const sel = { Agens: agent, [RESP_WEEK_DIM]: week };
    return {
      week,
      detections: statValue(ds, { ...sel, MEASURE_TYPE: "Antall_positive" }),
      tests: statValue(ds, { ...sel, MEASURE_TYPE: "Antall_Tester" }),
      rate: statValue(ds, { ...sel, MEASURE_TYPE: "Andel_positive" })
    };
  });
}

const WEEK_RE = /^(\d{4})-w?(\d{1,2})$/;

/** "2026-w46" or "2026-46" → "uke 46" */
export function weekLabel(w: string): string {
  const m = WEEK_RE.exec(w);
  return m ? `uke ${Number(m[2])}` : w;
}

/** Sorted week codes like 2026-w46 or 2026-46. */
export function sortWeeks(codes: string[]): string[] {
  const key = (w: string) => {
    const m = WEEK_RE.exec(w);
    return m ? Number(m[1]) * 100 + Number(m[2]) : -1;
  };
  return codes.filter((w) => key(w) > 0).sort((a, b) => key(a) - key(b));
}

export type Trend = "opp" | "ned" | "flat";

/** Compares the latest share with the week before; small changes count as flat. */
export function trend(series: WeekPoint[]): Trend {
  const vals = series.map((p) => p.rate).filter((v): v is number => v !== null);
  if (vals.length < 2) return "flat";
  const [prev, last] = vals.slice(-2);
  const diff = last - prev;
  if (Math.abs(diff) < Math.max(0.2, prev * 0.1)) return "flat";
  return diff > 0 ? "opp" : "ned";
}

/* ---------- MET air quality ---------- */

export interface AirNow {
  place: string;
  from: string;
  aqi: number;
  worst: { aqi: number; at: string };
  parts: { key: string; label: string; value: number; aqi: number }[];
}

const AIR_PARTS: [string, string][] = [
  ["pm25", "PM2,5"],
  ["pm10", "PM10"],
  ["no2", "NO₂"],
  ["o3", "O₃"]
];

interface MetVar {
  value: number;
}
interface MetAir {
  meta?: { location?: { name?: string } };
  data?: { time?: { from: string; to: string; variables: Record<string, MetVar> }[] };
}

export function summarizeAir(json: MetAir, now = Date.now()): AirNow | null {
  const times = json.data?.time ?? [];
  if (times.length === 0) return null;
  const current = times.find((t) => Date.parse(t.to) > now) ?? times[0];
  const next24 = times.filter((t) => Date.parse(t.to) > now && Date.parse(t.from) < now + 24 * 3600 * 1000);
  let worst = { aqi: current.variables.AQI?.value ?? 0, at: current.from };
  for (const t of next24) {
    const v = t.variables.AQI?.value ?? 0;
    if (v > worst.aqi) worst = { aqi: v, at: t.from };
  }
  const parts = AIR_PARTS.flatMap(([key, label]) => {
    const value = current.variables[`${key}_concentration`]?.value;
    const aqi = current.variables[`AQI_${key}`]?.value;
    return typeof value === "number" && typeof aqi === "number" ? [{ key, label, value, aqi }] : [];
  });
  return {
    place: json.meta?.location?.name ?? "",
    from: current.from,
    aqi: current.variables.AQI?.value ?? 0,
    worst,
    parts
  };
}

/** MET's index: under 2 low, 2–3 moderate, 3–4 high, 4 and up very high. */
export function airLevel(aqi: number): { label: string; level: 0 | 1 | 2 | 3 } {
  if (aqi < 2) return { label: "Lav", level: 0 };
  if (aqi < 3) return { label: "Moderat", level: 1 };
  if (aqi < 4) return { label: "Høy", level: 2 };
  return { label: "Svært høy", level: 3 };
}

/* ---------- Open-Meteo pollen ---------- */

export const POLLEN_KINDS = [
  { key: "alder_pollen", label: "Or", limits: [10, 100] },
  { key: "birch_pollen", label: "Bjørk", limits: [10, 100] },
  { key: "grass_pollen", label: "Gress", limits: [10, 30] },
  { key: "mugwort_pollen", label: "Burot", limits: [10, 30] }
] as const;

export interface PollenDay {
  date: string;
  values: { key: string; label: string; max: number | null; level: 0 | 1 | 2 | 3 }[];
}

/** 0 none, 1 low, 2 moderate, 3 heavy; thresholds in grains per m³. */
export function pollenLevel(v: number | null, limits: readonly [number, number]): 0 | 1 | 2 | 3 {
  if (v === null || v < 1) return 0;
  if (v < limits[0]) return 1;
  if (v < limits[1]) return 2;
  return 3;
}

interface OpenMeteo {
  hourly?: Record<string, (number | null)[] | string[]> & { time?: string[] };
}

export function summarizePollen(json: OpenMeteo): PollenDay[] {
  const time = (json.hourly?.time ?? []) as string[];
  const days = [...new Set(time.map((t) => t.slice(0, 10)))].slice(0, 3);
  return days.map((date) => ({
    date,
    values: POLLEN_KINDS.map((k) => {
      const series = (json.hourly?.[k.key] ?? []) as (number | null)[];
      let max: number | null = null;
      time.forEach((t, i) => {
        const v = series[i];
        if (t.startsWith(date) && typeof v === "number") max = Math.max(max ?? 0, v);
      });
      return { key: k.key, label: k.label, max, level: pollenLevel(max, k.limits) };
    })
  }));
}
