import { describe, expect, it } from "vitest";
import {
  decodeEntities,
  extractTable,
  groupByProduct,
  needsNewChoice,
  norDate,
  parseShortages,
  productName,
  searchShortages,
  shortDate
} from "./drugShortage";

const table = {
  Meldingsdato: ["26.11.2026 00:00:00", "20.11.2026 00:00:00", "01.11.2026 00:00:00", "01.10.2026 00:00:00", "02.10.2026 00:00:00", "03.10.2026 00:00:00"],
  "ATC-kode": ["C01CA24", "C01CA24", "QM01AH93", "N02BF02", "R05DA01", "A10BH03"],
  "Type legemiddel": ["Legemiddel til mennesker", "Legemiddel til mennesker", "Legemiddel til dyr", "Legemiddel til mennesker", "Legemiddel til mennesker", "Legemiddel til mennesker"],
  Legemiddelnavn: [
    "Emerade 150 mikrog injeksjonsvæske, 1 stk",
    "Emerade 300 mikrog injeksjonsvæske, 1 stk",
    "Cimalgex 30 mg tyggetablett, 8 stk",
    "Lyrica 75 mg kapsel, hard, 100 stk",
    "Cosylan 1,7 mg/ml mikstur, 180 ml",
    "Onglyza 5 mg tablett, 98 stk"
  ],
  "Virkestoff(er)": ["adrenalintartrat", "adrenalintartrat", "cimikoksib", "pregabalin", "etylmorfinhydroklorid", "saksagliptin"],
  Årsak: ["Kvalitetssvikt", "Kvalitetssvikt", "Utfasing", "Produksjonsproblemer", "Produksjonsproblemer", "Utfasing"],
  "Mangelperiode fra": ["01.12.2026 00:00:00", "01.12.2026 00:00:00", "", "", "", ""],
  "Mangelperiode til": ["31.12.2027 00:00:00", "30.06.2027 00:00:00", "", "10.12.2026 00:00:00", "05.01.2027 00:00:00", "01.02.2027 00:00:00"],
  "Informasjon/tiltak": [
    "Behandling med annet virkestoff bør vurderes",
    "Behandling med annet virkestoff bør vurderes",
    "Behandling med annet virkestoff bør vurderes",
    "Tilgjengelig legemiddel innen samme byttegruppe",
    "Behandling med annet virkestoff bør vurderes",
    "Behandling med annet virkestoff bør vurderes"
  ],
  "Informasjon på nettside": ["https://www.dmp.no/forsyningssikkerhet/legemiddelmangel/nyheter/emerade;linkObject;Mangel på Emerade", "", "", "", "https://evil.example/x;linkObject;x", ""],
  "Status pr. 27.11.2026": ["Kommende", "Pågående", "Pågående", "Pågående", "Pågående", "Avsluttet"]
};

describe("DMP drug shortages", () => {
  it("decodes the entities DMP uses", () => {
    expect(decodeEntities("&quot;S&#xF8;k&quot; &amp; &#xC5;r&#xA0;&#x2B;")).toBe('"Søk" & År +');
  });

  it("finds the table in the page", () => {
    const html = `<input id="excelData" value="${JSON.stringify({ A: ["Østradiol"] }).replace(/"/g, "&quot;").replace("Ø", "&#xD8;")}" />`;
    expect(extractTable(html)).toEqual({ A: ["Østradiol"] });
    expect(extractTable("<p>ingen tabell</p>")).toBeNull();
    expect(extractTable('<input id="excelData" value="{ikke json" />')).toBeNull();
  });

  it("keeps only active shortages for people", () => {
    const d = parseShortages(table);
    expect(d.asOf).toBe("2026-11-27");
    expect(d.items.map((s) => s.product)).toEqual(["Emerade", "Emerade", "Lyrica", "Cosylan"]);
    expect(d.items[0]).toMatchObject({ to: "2027-12-31", status: "Kommende", link: expect.stringContaining("dmp.no") });
    expect(d.items[3].link).toBeUndefined();
  });

  it("picks the shortages that need the doctor and groups packs", () => {
    const d = parseShortages(table);
    const groups = groupByProduct(d.items.filter(needsNewChoice));
    expect(groups.map((g) => [g.product, g.packs.length, g.to])).toEqual([
      ["Cosylan", 1, "2027-01-05"],
      ["Emerade", 2, "2027-12-31"]
    ]);
  });

  it("searches name, substance and ATC, with x spelled ks", () => {
    const d = parseShortages(table);
    expect(searchShortages(d.items, "pregabalin").map((s) => s.product)).toEqual(["Lyrica"]);
    expect(searchShortages(d.items, "adrenalin 300").length).toBe(1);
    expect(searchShortages(d.items, "C01CA").length).toBe(2);
    expect(searchShortages(d.items, "   ")).toEqual([]);
  });

  it("formats names and dates", () => {
    expect(productName("Insulin lispro Sanofi 100 E/ml injeksjonsvæske")).toBe("Insulin lispro Sanofi");
    expect(productName("Pneumovax  injeksjonsvæske, oppløsning")).toBe("Pneumovax");
    expect(norDate("05.01.2027 00:00:00")).toBe("2027-01-05");
    expect(norDate("")).toBe("");
    expect(shortDate("2027-01-05")).toBe("05.01.27");
  });
});
