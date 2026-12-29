import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fillSignature, profileName, profileSignature } from "@/lib/profile";
import { buildIndex, categoryPath, type Phrase, type PhraseCategory, type UserPhrase } from "@/app/utils/fraser";

export const dynamic = "force-dynamic";

/**
 * Everything the browser extension needs, in one answer: the shared phrases
 * for everyone, plus the signed-in user's own (read through RLS with the
 * user's cookie). Placeholders such as {signatur} are already filled in.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  const user = auth?.user ?? null;
  // A failing auth service must not look like "signed out" and wipe the user's phrases.
  if (authError && (authError.status ?? 0) >= 500) {
    return NextResponse.json({ error: "Innloggingen kunne ikke sjekkes" }, { status: 503, headers });
  }

  const [c, p, u] = await Promise.all([
    supabase.from("phrase_categories").select("id, parent_id, name, sort_order"),
    supabase.from("phrases").select("id, category_id, title, body, shortcut, sort_order"),
    user
      ? supabase.from("user_phrases").select("id, title, body, shortcut").order("title")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (c.error || p.error || u.error) {
    return NextResponse.json({ error: "Frasene kunne ikke hentes" }, { status: 503, headers });
  }

  const index = buildIndex((c.data ?? []) as PhraseCategory[], (p.data ?? []) as Phrase[]);
  const name = profileName(user);
  const signature = profileSignature(user);
  const fill = (text: string) => fillSignature(text, name, signature);

  return NextResponse.json(
    {
      innlogget: Boolean(user),
      felles: [...index.phraseById.values()]
        .filter((x) => index.categories.has(x.category_id))
        .map((x) => ({
          id: x.id,
          title: x.title,
          body: fill(x.body),
          code: x.shortcut,
          path: categoryPath(index, x.category_id).join(" › "),
        })),
      egne: ((u.data ?? []) as UserPhrase[]).map((x) => ({ id: x.id, title: x.title, body: fill(x.body), code: x.shortcut })),
    },
    { headers }
  );
}
