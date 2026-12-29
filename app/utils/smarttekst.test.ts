import { describe, expect, it } from "vitest";
import { hasFormat, parseSmart, plainText, richHtml, withoutCursor } from "./smarttekst";

const now = new Date(2026, 11, 29, 15, 36);
const run = (t: string, v = {}) => withoutCursor(parseSmart(t, now).render(v));

describe("smarttekst", () => {
  it("regner ut datoer", () => {
    expect(run("{dato} {dato lang} {ukedag} {klokkeslett}")).toBe("29.12.2026 29. desember 2026 tirsdag 15:36");
    expect(run("{dato+14} {dato-7} {dato+3m} {dato+2u}")).toBe("12.01.2027 22.12.2026 29.03.2027 12.01.2027");
    expect(run("uke {uke}, uke {uke+2}")).toBe("uke 53, uke 2");
    expect(withoutCursor(parseSmart("{dato+1m}", new Date(2027, 0, 31)).render())).toBe("28.02.2027");
  });
  it("merker det som ikke er fylt ut, og velger aldri funn selv", () => {
    const p = parseSmart("Øm {valg: høyre | venstre} i {felt: dager} dager. {valgfri: Ingen utstråling.}", now);
    expect(p.missing()).toBe(2);
    expect(p.render()).toBe("Øm [VELG: høyre / venstre] i [dager?] dager.");
    const [valg, felt, fri] = p.prompts.map((x) => x.key);
    expect(p.render({ [valg]: 1, [felt]: "3", [fri]: true })).toBe("Øm venstre i 3 dager. Ingen utstråling.");
  });
  it("spør én gang om samme felt, og tåler dato i valg", () => {
    expect(parseSmart("{felt: side} og {felt: Side}", now).prompts).toHaveLength(1);
    expect(parseSmart("{valg: {dato+7} | {dato+14}}", now).prompts[0].options).toEqual(["05.01.2027", "12.01.2027"]);
  });
  it("lar ukjente felt stå og sier fra", () => {
    const p = parseSmart("{tull} {navn} {", now);
    expect(p.render()).toBe("{tull} {navn} {");
    expect(p.errors).toHaveLength(2);
  });
  it("etterlater ikke tomme linjer", () => expect(run("A\n{valgfri: B}\nC")).toBe("A\nC"));
});

describe("formatering", () => {
  it("lager trygg HTML", () => {
    expect(richHtml("**Rygg** <img src=x onerror=1>")).toBe("<strong>Rygg</strong> &lt;img src=x onerror=1&gt;");
    expect(richHtml("# Funn\n- a\n- b")).toBe("<h3>Funn</h3><ul><li>a</li><li>b</li></ul>");
  });
  it("lar vanlig tekst være i fred", () => {
    for (const t of ["BT ____/____", "https://a.no//b", "5**2", "29. desember", "og/eller"]) {
      expect(hasFormat(t)).toBe(false);
      expect(plainText(t)).toBe(t);
    }
  });
});
