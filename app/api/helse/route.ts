import { NextResponse, type NextRequest } from "next/server";
import { clientKey, throttle } from "@/lib/email";
import {
  RESP_AGENTS,
  RESP_REGIONS,
  RESP_WEEK_DIM,
  agentSeries,
  cleanCoords,
  sortWeeks,
  summarizeAir,
  summarizePollen,
  trend
} from "@/lib/healthData";

/**
 * Open health data for the Widgets tab. Only fixed public sources are called
 * (no addresses from the user), and answers are cached:
 *   kilde=smitte  FHI Statistikk table 733, laboratory detections of eleven respiratory agents (&fylke=)
 *   kilde=luft    MET luftkvalitetsvarsel for a point
 *   kilde=pollen  Open-Meteo pollen forecast for a point
 */

export const runtime = "nodejs";

const FHI = "https://statistikk-data.fhi.no/api/open/v1/msis/Table";
const UA = "Legeassistent/1.0 (+https://legeassistent.no)";
const WEEKS = 12;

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

async function loadInfections(geo: string) {
  const weeks = await cached("uker733", 60 * 60 * 1000, async () => {
    const dims = await getJson(`${FHI}/733/dimension`);
    const weekDim = (dims.dimensions ?? dims).find((d: { code: string }) => d.code === RESP_WEEK_DIM);
    const flat: string[] = [];
    const walk = (cats: { value: string; children?: unknown[] }[]) =>
      cats.forEach((c) => {
        flat.push(c.value);
        if (Array.isArray(c.children)) walk(c.children as never);
      });
    walk(weekDim?.categories ?? []);
    return sortWeeks(flat).slice(-WEEKS);
  });
  if (weeks.length === 0) throw new Error("Fant ingen uker hos FHI");

  const ds = await getJson(`${FHI}/733/data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dimensions: [
        { code: "Agens", filter: "item", values: RESP_AGENTS.map((a) => a.code) },
        { code: RESP_WEEK_DIM, filter: "item", values: weeks },
        { code: "Aldersgruppe", filter: "item", values: ["Alle"] },
        { code: "Geo", filter: "item", values: [geo] },
        { code: "MEASURE_TYPE", filter: "item", values: ["Antall_Tester", "Antall_positive", "Andel_positive"] }
      ],
      response: { format: "json-stat2" }
    })
  });
  const agents = RESP_AGENTS.map((a) => {
    const series = agentSeries(ds, a.code, weeks);
    return { key: a.code, label: a.label, series, trend: trend(series) };
  });
  return {
    source: "FHI Statistikk, laboratoriepåvisninger av luftveisagens (MSIS)",
    region: RESP_REGIONS.find((r) => r.code === geo)?.label ?? "",
    weeks,
    agents
  };
}

export async function GET(request: NextRequest) {
  if (!throttle(`helse:${clientKey(request)}`, 60, 60 * 1000)) {
    return NextResponse.json({ error: "For mange forespørsler. Prøv igjen om litt." }, { status: 429 });
  }
  const p = request.nextUrl.searchParams;
  const kilde = p.get("kilde");

  try {
    if (kilde === "smitte") {
      const geo = p.get("fylke") ?? "0";
      if (!RESP_REGIONS.some((r) => r.code === geo)) {
        return NextResponse.json({ error: "Ukjent fylke." }, { status: 400 });
      }
      const data = await cached(`smitte:${geo}`, 60 * 60 * 1000, () => loadInfections(geo));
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
