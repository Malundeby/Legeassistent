import { NextResponse, type NextRequest } from "next/server";
import { FetchError, fetchPublic } from "@/lib/safeFetch";
import { clientKey, throttle } from "@/lib/email";
import { pdfProxyAccess } from "@/lib/pdfProxy";

/**
 * Fetches a public PDF from another site so the form filler (/skjema) can
 * open it in the browser. Only the blank form passes through here; what the
 * user fills in never leaves the browser. Nothing is stored.
 */

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "Mangler url" }, { status: 400 });

  // Only our own form filler may read PDFs through here. Someone who opens the
  // address in a tab, or puts it in a frame, is sent to the original site, so
  // other people's PDFs never appear as if they came from legeassistent.no.
  const access = pdfProxyAccess(request.headers, request.nextUrl.origin, raw);
  if (access.kind === "redirect") return NextResponse.redirect(access.to, 302);
  if (access.kind === "deny") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!throttle(`pdf:${clientKey(request)}`, 30, 60 * 1000)) {
    return NextResponse.json({ error: "For mange forespørsler. Prøv igjen om litt." }, { status: 429 });
  }

  try {
    const { bytes } = await fetchPublic(raw, {
      accept: "application/pdf,*/*;q=0.5",
      maxBytes: 20 * 1024 * 1024,
      userAgent: "Legeassistent PDF"
    });
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
    if (!head.includes("%PDF-")) {
      return NextResponse.json({ error: "Lenken er ikke en PDF" }, { status: 415 });
    }
    return new NextResponse(bytes as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
        // The answer depends on who asks (see pdfProxyAccess), so caches must keep them apart.
        Vary: "Sec-Fetch-Dest, Sec-Fetch-Site",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox"
      }
    });
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError("Ukjent feil");
    const message = err.message.replace("Filen er for stor", "PDF-en er for stor").replace(/^Kunne ikke hente \(/, "Kunne ikke hente PDF (");
    return NextResponse.json({ error: message }, { status: err.status === 413 ? 413 : err.status === 502 ? 502 : 400 });
  }
}
