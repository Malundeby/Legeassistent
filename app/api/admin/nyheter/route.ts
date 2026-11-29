import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/supabase/adminAuth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin decisions on suggested news: publish (shown under Utvalgt for
 * fastleger), reject (not suggested again) or undo (back to suggestions).
 */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(request: NextRequest) {
  const user = await requireAdmin();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  const link = str(body?.link, 2000);
  let url: URL | null = null;
  try {
    url = new URL(link);
  } catch {
    /* handled below */
  }
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    return NextResponse.json({ error: "Ugyldig lenke" }, { status: 400 });
  }

  const admin = createAdminClient();

  if (action === "undo") {
    const { error } = await admin.from("news_picks").delete().eq("link", link);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action !== "publish" && action !== "reject") {
    return NextResponse.json({ error: "Ukjent handling" }, { status: 400 });
  }
  const title = str(body?.title, 400);
  const source = str(body?.source, 80);
  if (!title || !source) return NextResponse.json({ error: "Mangler tittel eller kilde" }, { status: 400 });
  const date = str(body?.date, 40);
  const published_at = date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString() : null;
  const score = Number(body?.score);
  const reasons = Array.isArray(body?.reasons) ? body.reasons.map((r) => str(r, 80)).filter(Boolean).slice(0, 12) : [];

  const { error } = await admin.from("news_picks").upsert({
    link,
    title,
    summary: str(body?.summary, 1000) || null,
    source,
    published_at,
    score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0,
    category: str(body?.category, 60) || null,
    reasons,
    note: str(body?.note, 600) || null,
    status: action === "publish" ? "publisert" : "avvist",
    decided_at: new Date().toISOString()
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
