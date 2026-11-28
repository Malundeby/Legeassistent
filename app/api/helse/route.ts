import { NextResponse, type NextRequest } from "next/server";
import { clientKey, throttle } from "@/lib/email";
import { cleanCoords, sortWeeks, summarizeAir, summarizePollen, trend, weekSeries } from "@/lib/healthData";

/**
 * Open health data for the Widgets tab. Only fixed public sources are called
 * (no addresses from the user), and answers are cached:
 *   kilde=smitte  FHI Statistikk, laboratory detections of influenza, RSV and SARS-CoV-2
 *   kilde=luft    MET luftkvalitetsvarsel for a point
 *   kilde=pollen  Open-Meteo pollen forecast for a point
 */

export const runtime = "nodejs";

const FHI = "https://statistikk-data.fhi.no/api/open/v1/msis/Table";
const UA = "Legeassistent/1.0 (+https://legeassistent.no)";
const WEEKS = 12;

const AGENTS = [
  { key: "influensa", label: "Influensa", table: 724, extra: { code: "influenzatypeandsubtype", values: ["A+B"] } },
  { key: "covid", label: "Covid 19", table: 731, extra: null },
  { key: "rsv", label: "RS virus", table: 729, extra: { code: "rsvtype", values: ["A+B"] } }
] as const;

const memo = new Map<string, { at: number; data: unknown }>();

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  const data = await load();
  memo.set(key, { at: Date.now(), data });
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  return data;
}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: { Accept: "application/json", "User-Agent": UA, ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
    cache: "no-store"
  });
  if (!res.ok) throw new Error(`Kilden svarte ${res.status}`);
  return res.json();
}

async function loadInfections() {
  const dims = await getJson(`${FHI}/724/dimension`);
  const weekDim = (dims.dimensions ?? dims).find((d: { code: string }) => d.code === "dateusedforstatistics");
  const flat: string[] = [];
  const walk = (cats: { value: string; children?: unknown[] }[]) =>
    cats.forEach((c) => {
      flat.push(c.value);
      if (Array.isArray(c.children)) walk(c.children as never);
    });
  walk(weekDim?.categories ?? []);
  const weeks = sortWeeks(flat).slice(-WEEKS);
  if (weeks.length === 0) throw new Error("Fant ingen uker hos FHI");

  const agents = await Promise.all(
    AGENTS.map(async (a) => {
      const dimensions = [
        { code: "dateusedforstatistics", filter: "item", values: weeks },
        { code: "aldersgruppe", filter: "item", values: ["Alle"] },
        { code: "surveillancetype", filter: "item", values: ["NONSTL"] },
        { code: "MEASURE_TYPE", filter: "item", values: ["Detections", "Tests", "pos_rate"] },
        ...(a.extra ? [{ code: a.extra.code, filter: "item", values: a.extra.values }] : [])
      ];
      const ds = await getJson(`${FHI}/${a.table}/data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dimensions, response: { format: "json-stat2" } })
      });
      const series = weekSeries(ds, weeks);
      return { key: a.key, label: a.label, series, trend: trend(series) };
    })
  );
  return { source: "FHI Statistikk, laboratoriepåvisninger (MSIS)", weeks, agents };
}

export async function GET(request: NextRequest) {
  if (!throttle(`helse:${clientKey(request)}`, 60, 60 * 1000)) {
    return NextResponse.json({ error: "For mange forespørsler. Prøv igjen om litt." }, { status: 429 });
  }
  const p = request.nextUrl.searchParams;
  const kilde = p.get("kilde");

  try {
    if (kilde === "smitte") {
      const data = await cached("smitte", 60 * 60 * 1000, loadInfections);
      return ok(data, 3600);
    }

    const c = cleanCoords(p.get("lat"), p.get("lon"));
    if (kilde === "luft" || kilde === "pollen") {
      if (!c) return NextResponse.json({ error: "Stedet må være i Norge." }, { status: 400 });
    }
    if (kilde === "luft" && c) {
      const data = await cached(`luft:${c.lat},${c.lon}`, 30 * 60 * 1000, async () => {
        const json = await getJson(
          `https://api.met.no/weatherapi/airqualityforecast/0.1/?lat=${c.lat}&lon=${c.lon}&areaclass=grunnkrets`
        );
        return { source: "MET Norge luftkvalitetsvarsel", raw: json };
      });
      const air = summarizeAir(data.raw);
      if (!air) return NextResponse.json({ error: "Ingen varsel for stedet." }, { status: 404 });
      return ok({ source: data.source, air }, 1800);
    }
    if (kilde === "pollen" && c) {
      const data = await cached(`pollen:${c.lat},${c.lon}`, 60 * 60 * 1000, async () => {
        const json = await getJson(
          `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${c.lat}&longitude=${c.lon}` +
            `&hourly=alder_pollen,birch_pollen,grass_pollen,mugwort_pollen&forecast_days=3&timezone=Europe%2FOslo`
        );
        return { source: "Open-Meteo (CAMS Europa)", days: summarizePollen(json) };
      });
      return ok(data, 3600);
    }
    return NextResponse.json({ error: "Ukjent kilde" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Kunne ikke hente data akkurat nå." }, { status: 502 });
  }
}

function ok(data: unknown, seconds: number) {
  return NextResponse.json(data, {
    headers: { "Cache-Control": `public, max-age=300, s-maxage=${seconds}, stale-while-revalidate=${seconds * 4}` }
  });
}
