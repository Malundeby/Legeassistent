import { createAdminClient } from "@/lib/supabase/admin";
import { BUILTIN_FEEDS } from "@/lib/linkBoard";
import { fetchNewsSource } from "@/lib/newsServer";
import { rankNews, SUGGEST_AT } from "@/lib/newsScore";
import NewsSuggestions, { type PickRow } from "./NewsSuggestions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AGE_DAYS = 30;

export default async function AdminNyheterPage() {
  const results = await Promise.allSettled(BUILTIN_FEEDS.map((f) => fetchNewsSource(f.url)));
  const errors: string[] = [];
  const items = results.flatMap((r, i) => {
    const f = BUILTIN_FEEDS[i];
    if (r.status === "rejected") {
      errors.push(f.name);
      return [];
    }
    return r.value.items.map((it) => ({ ...it, source: f.name, feedId: f.id }));
  });

  const now = Date.now();
  const recent = items.filter((i) => !i.date || now - Date.parse(i.date) < MAX_AGE_DAYS * 86_400_000);
  const ranked = rankNews(recent, now);

  const { data: picks, error } = await createAdminClient()
    .from("news_picks")
    .select("link, title, source, status, note, score, category, decided_at")
    .order("decided_at", { ascending: false })
    .limit(500);

  const decided = new Set((picks ?? []).map((p) => p.link));
  const open = ranked.filter((r) => !decided.has(r.link));
  const published = (picks ?? []).filter((p) => p.status === "publisert") as PickRow[];
  const rejected = (picks ?? []).filter((p) => p.status === "avvist") as PickRow[];

  return (
    <div>
      <h2>Nyhetsforslag</h2>
      <p style={{ color: "var(--muted)", maxWidth: 760 }}>
        Saker fra de siste {MAX_AGE_DAYS} dagene, skåret etter relevans for fastleger. Kilde, ord i tittel og ingress og alder
        gir poeng. Saker med {SUGGEST_AT} poeng eller mer foreslås øverst. Det du publiserer, vises under «Utvalgt for
        fastleger» på Nyheter.
      </p>
      {error && (
        <p className="calc-card" style={{ color: "#b42318" }}>
          Kunne ikke lese tabellen news_picks ({error.message}). Kjør sql/0016_news_picks.sql i Supabase.
        </p>
      )}
      {errors.length > 0 && <p style={{ color: "var(--muted)" }}>Svarte ikke nå: {errors.join(", ")}.</p>}
      <NewsSuggestions items={open} published={published} rejected={rejected} suggestAt={SUGGEST_AT} />
    </div>
  );
}
