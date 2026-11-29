"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PLACES,
  RESP_REGIONS,
  airLevel,
  weekLabel,
  type AirNow,
  type Place,
  type PollenDay,
  type Trend,
  type WeekPoint,
} from "@/lib/healthData";
import "./HealthWidgets.css";

/**
 * Helsetall tab: live health data from open sources, and an overview of other
 * health APIs.
 */

const PLACE_KEY = "helse-sted";

interface Agent {
  key: string;
  label: string;
  series: WeekPoint[];
  trend: Trend;
}

type Load<T> =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ok"; data: T };

function useApi<T>(url: string | null): [Load<T>, () => void] {
  const [result, setResult] = useState<Load<T>>({ state: "loading" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    setResult({ state: "loading" });
    fetch(url)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Kunne ikke hente data.");
        return json as T;
      })
      .then((data) => alive && setResult({ state: "ok", data }))
      .catch(
        (e: Error) =>
          alive && setResult({ state: "error", message: e.message }),
      );
    return () => {
      alive = false;
    };
  }, [url, nonce]);
  return [result, useCallback(() => setNonce((n) => n + 1), [])];
}

function loadPlace(): Place {
  try {
    const raw = localStorage.getItem(PLACE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (
        typeof p?.lat === "number" &&
        typeof p?.lon === "number" &&
        typeof p?.name === "string"
      )
        return p;
    }
  } catch {
    /* ignore */
  }
  return PLACES[0];
}

export default function HealthWidgets() {
  const [place, setPlace] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");

  useEffect(() => setPlace(loadPlace()), []);

  const choose = (p: Place) => {
    setPlace(p);
    setLocError("");
    try {
      localStorage.setItem(PLACE_KEY, JSON.stringify(p));
    } catch {
      /* ignore */
    }
  };

  const useMyPosition = () => {
    if (!navigator.geolocation) {
      setLocError("Nettleseren kan ikke finne posisjonen.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        choose({
          name: "Min posisjon",
          lat: Math.round(pos.coords.latitude * 100) / 100,
          lon: Math.round(pos.coords.longitude * 100) / 100,
        });
      },
      () => {
        setLocating(false);
        setLocError("Fikk ikke tilgang til posisjonen.");
      },
      { maximumAge: 3600 * 1000, timeout: 10000 },
    );
  };

  const q = place ? `lat=${place.lat}&lon=${place.lon}` : null;
  const known = place && PLACES.some((p) => p.name === place.name);

  return (
    <div className="hw">
      <div className="hw-bar">
        <div>
          <h2>Helsetall</h2>
          <p>Oppdaterte helsedata fra åpne kilder.</p>
        </div>
      </div>

      <div className="hw-tall">
        <InfectionCard />

        <div className="hw-col">
          <div className="hw-place">
            <label htmlFor="hw-place">Sted for luft og pollen</label>
            <div className="hw-place-row">
              <select
                id="hw-place"
                value={known ? place!.name : "__mine"}
                onChange={(e) => {
                  const p = PLACES.find((x) => x.name === e.target.value);
                  if (p) choose(p);
                }}
              >
                {!known && place && (
                  <option value="__mine">{place.name}</option>
                )}
                {PLACES.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="hw-btn"
                onClick={useMyPosition}
                disabled={locating}
              >
                {locating ? "Finner…" : "📍 Min posisjon"}
              </button>
            </div>
            {locError && <small className="hw-err">{locError}</small>}
          </div>
          <AirCard query={q} placeName={place?.name ?? ""} />
          <PollenCard query={q} />
        </div>
      </div>

      <ApiOverview />
    </div>
  );
}

/* ---------- Cards ---------- */

function Card({
  title,
  icon,
  sub,
  source,
  children,
  onReload,
}: {
  title: string;
  icon: string;
  sub?: string;
  source?: string;
  children: React.ReactNode;
  onReload?: () => void;
}) {
  return (
    <section className="hw-card">
      <div className="hw-card-head">
        <span className="hw-icon" aria-hidden>
          {icon}
        </span>
        <div className="hw-card-title">
          <h3>{title}</h3>
          {sub && <small>{sub}</small>}
        </div>
        {onReload && (
          <button
            type="button"
            className="hw-reload"
            onClick={onReload}
            title="Hent på nytt"
            aria-label="Hent på nytt"
          >
            ↻
          </button>
        )}
      </div>
      <div className="hw-card-body">{children}</div>
      {source && <div className="hw-source">Kilde: {source}</div>}
    </section>
  );
}

function Status<T>({
  load,
  children,
}: {
  load: Load<T>;
  children: (data: T) => React.ReactNode;
}) {
  if (load.state === "loading") return <div className="hw-muted">Henter…</div>;
  if (load.state === "error")
    return <div className="hw-err">{load.message}</div>;
  return <>{children(load.data)}</>;
}

const TREND_TEXT: Record<Trend, string> = {
  opp: "↗ økende",
  ned: "↘ synkende",
  flat: "→ stabil",
};

const REGION_KEY = "helse-fylke";

function InfectionCard() {
  const [region, setRegion] = useState<string | null>(null);
  useEffect(() => {
    let r = "0";
    try {
      r = localStorage.getItem(REGION_KEY) ?? "0";
    } catch {
      /* ignore */
    }
    setRegion(RESP_REGIONS.some((x) => x.code === r) ? r : "0");
  }, []);
  const [load, reload] = useApi<{
    source: string;
    region: string;
    weeks: string[];
    agents: Agent[];
  }>(
    region === null
      ? null
      : `/api/helse?kilde=smitte&fylke=${encodeURIComponent(region)}`,
  );
  const last =
    load.state === "ok" ? load.data.weeks[load.data.weeks.length - 1] : "";
  const pick = (r: string) => {
    setRegion(r);
    try {
      localStorage.setItem(REGION_KEY, r);
    } catch {
      /* ignore */
    }
  };
  return (
    <Card
      title="Luftveisinfeksjoner"
      icon="🦠"
      sub={
        last
          ? `Andel positive prøver, ${weekLabel(last)}`
          : "Andel positive prøver"
      }
      source={load.state === "ok" ? load.data.source : "FHI Statistikk"}
      onReload={reload}
    >
      <select
        className="hw-region"
        aria-label="Fylke for smittetall"
        value={region ?? "0"}
        onChange={(e) => pick(e.target.value)}
      >
        {RESP_REGIONS.map((r) => (
          <option key={r.code} value={r.code}>
            {r.label}
          </option>
        ))}
      </select>
      <Status load={load}>
        {(d) => {
          const rows = [...d.agents].sort(
            (a, b) =>
              (b.series[b.series.length - 1]?.rate ?? -1) -
              (a.series[a.series.length - 1]?.rate ?? -1),
          );
          return (
            <table className="hw-resp">
              <thead>
                <tr>
                  <th>Agens</th>
                  <th aria-label="Siste 12 uker" />
                  <th className="hw-num">Andel</th>
                  <th aria-label="Trend" />
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const p = a.series[a.series.length - 1];
                  return (
                    <tr
                      key={a.key}
                      title={`${p?.detections ?? "–"} positive av ${p?.tests ?? "–"} prøver`}
                    >
                      <th>{a.label}</th>
                      <td className="hw-spark-cell">
                        <Sparkline series={a.series} />
                      </td>
                      <td className="hw-num">
                        <strong>
                          {p?.rate != null
                            ? `${p.rate.toFixed(1).replace(".", ",")} %`
                            : "–"}
                        </strong>
                      </td>
                      <td
                        className={`hw-trend hw-trend-${a.trend}`}
                        title={TREND_TEXT[a.trend]}
                      >
                        {TREND_ARROW[a.trend]}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
        }}
      </Status>
      <p className="hw-note">
        Kurvene viser de siste 12 ukene. FHI oppdaterer hver uke. Hold musen
        over en rad for antall prøver.
      </p>
    </Card>
  );
}

const TREND_ARROW: Record<Trend, string> = { opp: "↗", ned: "↘", flat: "→" };

function Sparkline({ series }: { series: WeekPoint[] }) {
  const vals = series.map((p) => p.rate ?? 0);
  const max = Math.max(1, ...vals);
  const w = 200;
  const h = 34;
  const step = vals.length > 1 ? w / (vals.length - 1) : w;
  const pts = vals.map(
    (v, i) =>
      `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 6)).toFixed(1)}`,
  );
  const tip = series
    .map(
      (p) =>
        `${weekLabel(p.week)}: ${p.rate != null ? p.rate.toFixed(1) : "–"} %`,
    )
    .join("\n");
  return (
    <svg
      className="hw-spark"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={tip}
    >
      <title>{tip}</title>
      <polygon
        points={`0,${h} ${pts.join(" ")} ${w},${h}`}
        className="hw-spark-fill"
      />
      <polyline points={pts.join(" ")} className="hw-spark-line" />
    </svg>
  );
}

function clock(iso: string) {
  return new Date(iso).toLocaleTimeString("nb-NO", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Oslo",
  });
}

function AirCard({
  query,
  placeName,
}: {
  query: string | null;
  placeName: string;
}) {
  const [load, reload] = useApi<{ source: string; air: AirNow }>(
    query ? `/api/helse?kilde=luft&${query}` : null,
  );
  return (
    <Card
      title="Luftkvalitet"
      icon="🌬️"
      sub={placeName ? `${placeName}, nå og neste døgn` : "Nå og neste døgn"}
      source="MET Norge"
      onReload={reload}
    >
      <Status load={load}>
        {({ air }) => {
          const now = airLevel(air.aqi);
          const worst = airLevel(air.worst.aqi);
          return (
            <>
              <div className="hw-air-now">
                <span className={`hw-level hw-l${now.level}`}>{now.label}</span>
                <span className="hw-muted">
                  nå, indeks {air.aqi.toFixed(1).replace(".", ",")}
                </span>
              </div>
              <p className="hw-air-worst">
                Høyest neste døgn: <strong>{worst.label}</strong>
                {air.worst.aqi > air.aqi
                  ? ` rundt kl. ${clock(air.worst.at)}`
                  : ""}
              </p>
              <table className="hw-table">
                <tbody>
                  {air.parts.map((p) => {
                    const l = airLevel(p.aqi);
                    return (
                      <tr key={p.key}>
                        <th>{p.label}</th>
                        <td>{Math.round(p.value)} µg/m³</td>
                        <td>
                          <span className={`hw-dot hw-l${l.level}`} /> {l.label}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {now.level >= 2 && (
                <p className="hw-advice">
                  Pasienter med astma, KOLS eller hjertesykdom bør unngå hard
                  fysisk aktivitet ute.
                </p>
              )}
            </>
          );
        }}
      </Status>
    </Card>
  );
}

const POLLEN_TEXT = ["Ingen", "Lite", "Moderat", "Kraftig"];

function dayName(date: string, i: number) {
  if (i === 0) return "I dag";
  if (i === 1) return "I morgen";
  return new Date(`${date}T12:00:00`).toLocaleDateString("nb-NO", {
    weekday: "short",
  });
}

function PollenCard({ query }: { query: string | null }) {
  const [load, reload] = useApi<{ source: string; days: PollenDay[] }>(
    query ? `/api/helse?kilde=pollen&${query}` : null,
  );
  return (
    <Card
      title="Pollen"
      icon="🌿"
      sub="Varsel tre dager"
      source={load.state === "ok" ? load.data.source : "Open-Meteo"}
      onReload={reload}
    >
      <Status load={load}>
        {({ days }) => {
          const none = days.every((d) => d.values.every((v) => v.level === 0));
          if (days.length === 0)
            return <div className="hw-muted">Ingen varsel.</div>;
          return (
            <>
              <table className="hw-table hw-pollen">
                <thead>
                  <tr>
                    <th />
                    {days.map((d, i) => (
                      <th key={d.date}>{dayName(d.date, i)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {days[0].values.map((v, row) => (
                    <tr key={v.key}>
                      <th>{v.label}</th>
                      {days.map((d) => {
                        const cell = d.values[row];
                        return (
                          <td
                            key={d.date}
                            title={
                              cell.max != null
                                ? `${Math.round(cell.max)} korn/m³`
                                : "Ingen data"
                            }
                          >
                            <span className={`hw-dot hw-p${cell.level}`} />{" "}
                            {POLLEN_TEXT[cell.level]}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {none && (
                <p className="hw-note">
                  Ingen pollen i lufta nå. Sesongen starter vanligvis med or og
                  hassel i februar og mars.
                </p>
              )}
              <p className="hw-note">
                Modellvarsel for Europa, mindre presist enn{" "}
                <a
                  href="https://www.naaf.no/pollenvarsel/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  NAAFs pollenvarsel
                </a>
                .
              </p>
            </>
          );
        }}
      </Status>
    </Card>
  );
}

/* ---------- Overview of health APIs ---------- */

type ApiStatus = "aktiv" | "mulig" | "nokkel" | "ingen";

const STATUS_TEXT: Record<ApiStatus, string> = {
  aktiv: "I bruk her",
  mulig: "Åpent, ikke i bruk",
  nokkel: "Krever nøkkel",
  ingen: "Ikke API",
};

const APIS: {
  name: string;
  owner: string;
  what: string;
  status: ApiStatus;
  url: string;
}[] = [
  {
    name: "FHI Statistikk",
    owner: "Folkehelseinstituttet",
    what: "Påvisninger av elleve luftveisagens per fylke (MSIS), vaksinasjonsdekning (SYSVAK), reseptregisteret, dødsårsaker og folkehelseprofiler. Omtrent 400 tabeller.",
    status: "aktiv",
    url: "https://statistikk-data.fhi.no/api/open/v1/",
  },
  {
    name: "Luftkvalitetsvarsel",
    owner: "MET Norge",
    what: "Varsel for svevestøv, NO₂ og ozon per time for hele landet.",
    status: "aktiv",
    url: "https://api.met.no/weatherapi/airqualityforecast/0.1/documentation",
  },
  {
    name: "Pollenvarsel",
    owner: "Open-Meteo (CAMS)",
    what: "Modellvarsel for or, bjørk, gress og burot. Gratis for ikke kommersiell bruk.",
    status: "aktiv",
    url: "https://open-meteo.com/en/docs/air-quality-api",
  },
  {
    name: "Luftmålinger",
    owner: "Miljødirektoratet",
    what: "Målte verdier i sanntid fra målestasjonene.",
    status: "mulig",
    url: "https://api-luftmalinger.miljodirektoratet.no",
  },
  {
    name: "FAT kodeverk",
    owner: "Helsedirektoratet",
    what: "ICPC 2, ICD 10 og andre kodeverk med tekster. Kan gi kodesøk.",
    status: "mulig",
    url: "https://fat.kote.helsedirektoratet.no",
  },
  {
    name: "SSB Statistikkbanken",
    owner: "Statistisk sentralbyrå",
    what: "Befolkning, dødsårsaker og levekår per kommune.",
    status: "mulig",
    url: "https://data.ssb.no/api",
  },
  {
    name: "Innholds API (HAPI)",
    owner: "Helsedirektoratet",
    what: "Retningslinjer, veiledere og pakkeforløp, søkbart på ICPC 2 kode. Gratis nøkkel fra utviklerportalen.",
    status: "nokkel",
    url: "https://utvikler.helsedirektoratet.no",
  },
  {
    name: "FEST og SAFEST",
    owner: "DMP",
    what: "Alle legemidler, refusjon, byttegrupper og varsler. FHIR tilgang etter e post til FEST@dmp.no.",
    status: "nokkel",
    url: "https://www.dmp.no/om-oss/distribusjon-av-legemiddeldata",
  },
  {
    name: "Legemiddelmangel",
    owner: "DMP",
    what: "Bare nettside og varsler i EPJ.",
    status: "ingen",
    url: "https://www.dmp.no/forsyningssikkerhet/legemiddelmangel",
  },
  {
    name: "Norsk pollenvarsel",
    owner: "NAAF",
    what: "Bare nettside og app.",
    status: "ingen",
    url: "https://www.naaf.no/pollenvarsel/",
  },
];

function ApiOverview() {
  return (
    <details className="hw-apis">
      <summary>Om datakildene og andre helse APIer</summary>
      <p className="hw-muted">
        Kilder som er i bruk her, og kilder som kan tas i bruk senere.
      </p>
      <div className="hw-api-grid">
        {APIS.map((a) => (
          <a
            key={a.name}
            className={`hw-api hw-api-${a.status}`}
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <div className="hw-api-top">
              <strong>{a.name}</strong>
              <span className="hw-chip">{STATUS_TEXT[a.status]}</span>
            </div>
            <small>{a.owner}</small>
            <p>{a.what}</p>
          </a>
        ))}
      </div>
    </details>
  );
}
