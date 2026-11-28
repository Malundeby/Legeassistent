import { NextResponse, type NextRequest } from "next/server";
import { FetchError, fetchPublic } from "@/lib/safeFetch";

/**
 * Fetches a public PDF from another site so the form filler (/skjema) can
 * open it in the browser. Only the blank form passes through here; what the
 * user fills in never leaves the browser. Nothing is stored.
 */

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "Mangler url" }, { status: 400 });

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
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline"
      }
    });
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError("Ukjent feil");
    const message = err.message.replace("Filen er for stor", "PDF-en er for stor").replace(/^Kunne ikke hente \(/, "Kunne ikke hente PDF (");
    return NextResponse.json({ error: message }, { status: err.status === 413 ? 413 : err.status === 502 ? 502 : 400 });
  }
}
