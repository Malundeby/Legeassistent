import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** News the admin has picked for fastleger, newest pick first. Public. */

export const dynamic = "force-dynamic";

export async function GET() {
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
  const { data, error } = await createAdminClient()
    .from("news_picks")
    .select("link, title, summary, source, published_at, category, note, decided_at")
    .eq("status", "publisert")
    .gte("decided_at", since)
    .order("decided_at", { ascending: false })
    .limit(60);
  if (error) return NextResponse.json({ items: [] }, { status: 200 });
  return NextResponse.json(
    { items: data ?? [] },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=600" } }
  );
}
