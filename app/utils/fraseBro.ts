/**
 * Contact with the browser extension (extension/bro.js). The page posts
 * messages to itself; the extension's content script on this site answers.
 * Without the extension nothing answers, and the page works as before.
 */
export const BRO_SIDE = "legeassistent-side";
export const BRO_UTVIDELSE = "legeassistent-utvidelse";

export type InsertResult = { ok: true; host: string } | { ok: false; reason: "ingen-utvidelse" | "ingen-felt" | "endret-side" };

function post(message: Record<string, unknown>) {
  window.postMessage({ kilde: BRO_SIDE, ...message }, window.location.origin);
}

/** Asks the extension to fetch the phrases again (after edits or login changes). */
export function askExtensionToSync() {
  post({ type: "oppdater" });
}

function listen(handler: (data: Record<string, unknown>) => void) {
  const onMessage = (e: MessageEvent) => {
    if (e.source !== window || e.origin !== window.location.origin) return;
    if (e.data?.kilde !== BRO_UTVIDELSE) return;
    handler(e.data);
  };
  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

/** Calls back when the extension says it is present. smart: it understands formatting (1.1 and later). */
export function detectExtension(onFound: (smart: boolean) => void): () => void {
  const stop = listen((d) => d.type === "her" && onFound(d.smart === true));
  post({ type: "hallo" });
  return stop;
}

/** Inserts the text where the cursor last was in another tab. */
export function insertViaExtension(text: string, timeoutMs = 2500): Promise<InsertResult> {
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const finish = (r: InsertResult) => {
      clearTimeout(timer);
      stop();
      resolve(r);
    };
    const stop = listen((d) => {
      if (d.type !== "resultat" || d.id !== id) return;
      finish(
        d.ok ? { ok: true, host: String(d.host ?? "") } : { ok: false, reason: d.reason === "endret-side" ? "endret-side" : "ingen-felt" }
      );
    });
    const timer = setTimeout(() => finish({ ok: false, reason: "ingen-utvidelse" }), timeoutMs);
    post({ type: "sett-inn", id, text });
  });
}
