import type { SupabaseClient } from "@supabase/supabase-js";
import type { Signal, SignalMsg } from "@/lib/imagePeer";

/**
 * The private Realtime channel "img:<session id>" used to set up the direct
 * connection and to say "an image is waiting". Only the owner of an open
 * session may join (policies in sql/0020). Never carries image content.
 */
export async function openImageChannel(
  supabase: SupabaseClient,
  sessionId: string,
  onStatus: (ok: boolean) => void = () => {}
): Promise<{ signal: Signal; close: () => void }> {
  const handlers = new Set<(m: SignalMsg) => void>();
  try {
    await supabase.realtime.setAuth();
  } catch {
    /* not signed in to Realtime: the stored path still works */
  }
  const channel = supabase.channel(`img:${sessionId}`, {
    config: { private: true, broadcast: { self: false } }
  });
  channel.on("broadcast", { event: "sig" }, ({ payload }) => {
    handlers.forEach((h) => h(payload as SignalMsg));
  });
  channel.subscribe((status) => onStatus(status === "SUBSCRIBED"));
  const signal: Signal = {
    send(msg) {
      void channel.send({ type: "broadcast", event: "sig", payload: msg }).catch(() => undefined);
    },
    on(h) {
      handlers.add(h);
      return () => handlers.delete(h);
    }
  };
  return {
    signal,
    close: () => {
      handlers.clear();
      void supabase.removeChannel(channel);
    }
  };
}
