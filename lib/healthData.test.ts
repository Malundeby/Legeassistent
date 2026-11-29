import { describe, expect, it } from "vitest";
import { airLevel, cleanCoords, pollenLevel, sortWeeks, statValue, summarizeAir, summarizePollen, trend, weekSeries } from "./healthData";

const ds = {
  id: ["aldersgruppe", "dateusedforstatistics", "MEASURE_TYPE"],
  size: [1, 2, 3],
  value: [100, 5206, 1.9, 400, 5957, 6.7],
  dimension: {
    aldersgruppe: { category: { index: { Alle: 0 } } },
    dateusedforstatistics: { category: { index: { "2026-w45": 0, "2026-w46": 1 } } },
    MEASURE_TYPE: { category: { index: ["Detections", "Tests", "pos_rate"] } }
  }
};

describe("healthData", () => {
  it("reads json-stat2 values by code", () => {
    expect(statValue(ds, { dateusedforstatistics: "2026-w46", MEASURE_TYPE: "Tests" })).toBe(5957);
    expect(statValue(ds, { dateusedforstatistics: "2026-w99", MEASURE_TYPE: "Tests" })).toBeNull();
    const s = weekSeries(ds, ["2026-w45", "2026-w46"]);
    expect(s[1]).toEqual({ week: "2026-w46", detections: 400, tests: 5957, rate: 6.7 });
    expect(trend(s)).toBe("opp");
  });

  it("sorts weeks across years", () => {
    expect(sortWeeks(["2026-w2", "2025-w52", "x", "2026-w10"])).toEqual(["2025-w52", "2026-w2", "2026-w10"]);
  });

  it("only accepts places in Norway", () => {
    expect(cleanCoords("59.9123", "10.7456")).toEqual({ lat: 59.91, lon: 10.75 });
    expect(cleanCoords("48.8", "2.3")).toBeNull();
    expect(cleanCoords("abc", "10")).toBeNull();
  });

  it("summarizes air quality", () => {
    const t = (from: string, to: string, aqi: number) => ({
      from,
      to,
      variables: { AQI: { value: aqi }, pm10_concentration: { value: 12 }, AQI_pm10: { value: aqi } }
    });
    const air = summarizeAir(
      {
        meta: { location: { name: "Sorgendal" } },
        data: { time: [t("2026-11-28T18:00:00Z", "2026-11-28T19:00:00Z", 1.5), t("2026-11-29T07:00:00Z", "2026-11-29T08:00:00Z", 2.4)] }
      },
      Date.parse("2026-11-28T18:30:00Z")
    )!;
    expect(air.place).toBe("Sorgendal");
    expect(air.aqi).toBe(1.5);
    expect(air.worst.aqi).toBe(2.4);
    expect(air.parts).toHaveLength(1);
    expect(airLevel(1.5).label).toBe("Lav");
    expect(airLevel(3.2).label).toBe("Høy");
  });

  it("summarizes pollen per day", () => {
    const days = summarizePollen({
      hourly: {
        time: ["2026-04-01T10:00", "2026-04-01T11:00", "2026-04-02T10:00"],
        alder_pollen: [null, null, null],
        birch_pollen: [5, 140, 20],
        grass_pollen: [0, 0, 0],
        mugwort_pollen: [0, 0, 0]
      }
    });
    expect(days).toHaveLength(2);
    expect(days[0].values[1]).toMatchObject({ label: "Bjørk", max: 140, level: 3 });
    expect(days[1].values[1].level).toBe(2);
    expect(days[0].values[0].max).toBeNull();
    expect(pollenLevel(0.4, [10, 100])).toBe(0);
  });
});

import { agentSeries, weekLabel } from "./healthData";

describe("table 733", () => {
  it("reads agents and handles 2026-47 weeks", () => {
    const ds733 = {
      id: ["Agens", "xPrøveåruke", "MEASURE_TYPE"],
      size: [2, 1, 3],
      value: [6298, 981, 15.6, 8441, 865, 10.2],
      dimension: {
        Agens: { category: { index: { Rhinovirus: 0, "Influensavirus A": 1 } } },
        "xPrøveåruke": { category: { index: { "2026-47": 0 } } },
        MEASURE_TYPE: { category: { index: { Antall_Tester: 0, Antall_positive: 1, Andel_positive: 2 } } }
      }
    };
    expect(agentSeries(ds733, "Influensavirus A", ["2026-47"])[0]).toEqual({ week: "2026-47", tests: 8441, detections: 865, rate: 10.2 });
    expect(weekLabel("2026-47")).toBe("uke 47");
    expect(sortWeeks(["2026-47", "2025-52", "2026-3"])).toEqual(["2025-52", "2026-3", "2026-47"]);
  });
});
