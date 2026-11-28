import { lookup, type LookupAddress } from "dns";
import { request as httpsRequest } from "https";
import { isIP } from "net";
import type { IncomingMessage } from "http";
import { isPrivateAddress } from "@/lib/netGuard";

/**
 * Server-side download of a public https address, for the PDF and news
 * proxies. Internal and private addresses are refused, also after redirects,
 * and the address is checked in the same DNS lookup that is used to connect
 * (so it cannot be switched in between: DNS rebinding). Size and time are capped.
 */

export class FetchError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function assertPublicHttps(url: URL) {
  if (url.protocol !== "https:") throw new FetchError("Bare https-lenker kan åpnes.");
  if (url.username || url.password) throw new FetchError("Ugyldig lenke.");
  if (url.port && url.port !== "443") throw new FetchError("Ugyldig lenke.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateAddress(host)) throw new FetchError("Lenken peker ikke til en offentlig nettside.");
}

function publicLookup(
  hostname: string,
  options: { all?: boolean } | number,
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void
) {
  lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, "");
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(Object.assign(new Error("Lenken peker ikke til en offentlig nettside."), { code: "EPRIVATE" }), "");
    }
    if (typeof options === "object" && options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

function get(url: URL, accept: string, userAgent: string): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      { method: "GET", lookup: publicLookup as never, headers: { Accept: accept, "User-Agent": userAgent }, timeout: 15000 },
      resolve
    );
    req.on("timeout", () => req.destroy(new FetchError("Tidsavbrudd ved henting.", 504)));
    req.on("error", reject);
    req.end();
  });
}

export interface Fetched {
  url: URL;
  contentType: string;
  bytes: Uint8Array;
}

export async function fetchPublic(
  raw: string,
  { accept = "*/*", maxBytes = 2 * 1024 * 1024, userAgent = "Legeassistent", maxRedirects = 3 } = {}
): Promise<Fetched> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError("Ugyldig url");
  }
  try {
    let response: IncomingMessage | null = null;
    for (let i = 0; i <= maxRedirects; i++) {
      assertPublicHttps(url);
      response = await get(url, accept, userAgent);
      const location = response.headers.location;
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400 && location) {
        response.resume();
        url = new URL(location, url);
        continue;
      }
      break;
    }
    const status = response?.statusCode ?? 0;
    if (!response || status < 200 || status >= 300) {
      response?.resume();
      throw new FetchError(`Kunne ikke hente (${status || "ukjent"})`, 502);
    }
    if (Number(response.headers["content-length"] ?? 0) > maxBytes) {
      response.destroy();
      throw new FetchError("Filen er for stor", 413);
    }
    const chunks: Buffer[] = [];
    let total = 0;
    const deadline = AbortSignal.timeout(30000);
    for await (const chunk of response as AsyncIterable<Buffer>) {
      total += chunk.byteLength;
      if (total > maxBytes || deadline.aborted) {
        response.destroy();
        throw new FetchError(deadline.aborted ? "Tidsavbrudd ved henting." : "Filen er for stor", 413);
      }
      chunks.push(chunk);
    }
    return { url, contentType: String(response.headers["content-type"] ?? ""), bytes: new Uint8Array(Buffer.concat(chunks)) };
  } catch (e) {
    if (e instanceof FetchError) throw e;
    const code = (e as NodeJS.ErrnoException)?.code;
    throw new FetchError(
      code === "ENOTFOUND" || code === "EAI_AGAIN"
        ? "Fant ikke nettstedet."
        : code === "ECONNREFUSED" || code === "ECONNRESET" || code === "CERT_HAS_EXPIRED" || code?.startsWith("ERR_TLS")
          ? "Kunne ikke koble til nettstedet."
          : e instanceof Error
            ? e.message
            : "Ukjent feil"
    );
  }
}
