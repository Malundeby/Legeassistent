import { isCrossSite } from "./track";

export type PdfProxyAccess = { kind: "allow" } | { kind: "deny" } | { kind: "redirect"; to: string };

/** Navigations and frames: the browser is loading the address as a page, not our scripts reading it. */
const PAGE_DESTS = new Set(["document", "iframe", "frame", "embed", "object"]);

/**
 * Who may read a PDF through /api/pdf. Our own pages (fetch from pdf.js) are
 * allowed. Opening the address as a page sends the browser to the original
 * https address instead. Reads from other sites are refused.
 */
export function pdfProxyAccess(headers: Headers, ownOrigin: string, raw: string): PdfProxyAccess {
  const dest = headers.get("sec-fetch-dest");
  if (dest && PAGE_DESTS.has(dest)) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:") return { kind: "redirect", to: url.toString() };
    } catch {
      /* fall through */
    }
    return { kind: "deny" };
  }
  if (isCrossSite(headers, ownOrigin)) return { kind: "deny" };
  return { kind: "allow" };
}
