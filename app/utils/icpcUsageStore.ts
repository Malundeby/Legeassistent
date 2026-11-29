import { createClient } from "@/lib/supabase/client";
import { cleanGroup, cleanTags, cleanUsage, isIcpcCode, type IcpcUsage } from "@/lib/icpcUsage";

/**
 * The signed-in user's starred ICPC-2 codes and copy counts in public.user_icpc
 * (sql/0017). Row level security limits every query to the user's own rows.
 */

export async function loadIcpcUsage(userId: string): Promise<Map<string, IcpcUsage>> {
  const { data, error } = await createClient()
    .from("user_icpc")
    .select("code, starred, copies, last_copied_at, grp, tags")
    .eq("user_id", userId);
  return error ? new Map() : cleanUsage(data);
}

export async function saveIcpcStar(userId: string, code: string, starred: boolean): Promise<string | null> {
  if (!isIcpcCode(code)) return "Ugyldig kode";
  const { error } = await createClient()
    .from("user_icpc")
    .upsert({ user_id: userId, code, starred, updated_at: new Date().toISOString() }, { onConflict: "user_id,code" });
  return error ? error.message : null;
}

export async function countIcpcCopy(code: string): Promise<string | null> {
  if (!isIcpcCode(code)) return "Ugyldig kode";
  const { error } = await createClient().rpc("icpc_copied", { p_code: code });
  return error ? error.message : null;
}

/** Put a code in a favourite group (null = no group). This also stars it. */
export async function saveIcpcGroup(userId: string, code: string, group: string | null): Promise<string | null> {
  if (!isIcpcCode(code)) return "Ugyldig kode";
  const { error } = await createClient()
    .from("user_icpc")
    .upsert({ user_id: userId, code, starred: true, grp: cleanGroup(group), updated_at: new Date().toISOString() }, { onConflict: "user_id,code" });
  return error ? error.message : null;
}

/** Give every code in group `from` the group `to` (null = no group). */
export async function renameIcpcGroup(userId: string, from: string, to: string | null): Promise<string | null> {
  const { error } = await createClient()
    .from("user_icpc")
    .update({ grp: cleanGroup(to), updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("grp", from);
  return error ? error.message : null;
}

/** Set all of the user's copy counts to zero (Mest brukt starts again). */
export async function resetIcpcCopies(userId: string): Promise<string | null> {
  const { error } = await createClient()
    .from("user_icpc")
    .update({ copies: 0, last_copied_at: null, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .gt("copies", 0);
  return error ? error.message : null;
}

/** Replace a code's keywords. This also stars it. */
export async function saveIcpcTags(userId: string, code: string, tags: string[]): Promise<string | null> {
  if (!isIcpcCode(code)) return "Ugyldig kode";
  const { error } = await createClient()
    .from("user_icpc")
    .upsert({ user_id: userId, code, starred: true, tags: cleanTags(tags), updated_at: new Date().toISOString() }, { onConflict: "user_id,code" });
  return error ? error.message : null;
}
