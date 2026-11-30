import { describe, expect, it } from "vitest";
import { pdfProxyAccess } from "./pdfProxy";

const own = "https://legeassistent.no";
const pdf = "https://example.com/skjema.pdf";
const h = (o: Record<string, string>) => new Headers(o);

describe("pdfProxyAccess", () => {
  it("allows our own pages to read the PDF", () => {
    expect(pdfProxyAccess(h({ "sec-fetch-dest": "empty", "sec-fetch-site": "same-origin" }), own, pdf)).toEqual({ kind: "allow" });
    expect(pdfProxyAccess(h({}), own, pdf)).toEqual({ kind: "allow" });
  });
  it("sends a page visit to the original site", () => {
    expect(pdfProxyAccess(h({ "sec-fetch-dest": "document", "sec-fetch-site": "none" }), own, pdf)).toEqual({ kind: "redirect", to: pdf });
    expect(pdfProxyAccess(h({ "sec-fetch-dest": "iframe", "sec-fetch-site": "cross-site" }), own, pdf)).toEqual({ kind: "redirect", to: pdf });
  });
  it("never redirects to anything but https", () => {
    expect(pdfProxyAccess(h({ "sec-fetch-dest": "document" }), own, "javascript:alert(1)")).toEqual({ kind: "deny" });
    expect(pdfProxyAccess(h({ "sec-fetch-dest": "document" }), own, "http://example.com/a.pdf")).toEqual({ kind: "deny" });
  });
  it("refuses other sites", () => {
    expect(pdfProxyAccess(h({ "sec-fetch-dest": "empty", "sec-fetch-site": "cross-site" }), own, pdf)).toEqual({ kind: "deny" });
    expect(pdfProxyAccess(h({ origin: "https://evil.example" }), own, pdf)).toEqual({ kind: "deny" });
  });
});
