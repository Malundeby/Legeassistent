/**
 * Photo transfer from phone to PC (Bilder tab): encryption and the small
 * protocol on top of WebRTC. Runs in the browser (and in tests on Node, which
 * has the same Web Crypto API).
 *
 * The PC makes a random AES-GCM key and puts it after # in the QR link. The
 * part after # is never sent to any server, so only the phone that scanned the
 * code and the PC that showed it can read the images.
 */

export const MAX_IMAGES = 20;
/** Largest file the phone accepts before it is shrunk. */
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
/** Longest side after shrinking. Enough for a journal, small enough to send fast. */
export const MAX_SIDE = 2500;
/** The QR code works for 10 minutes; the session lasts 30. */
export const QR_MINUTES = 10;
export const SESSION_MINUTES = 30;
/** The PC page empties itself after this long without use. */
export const IDLE_MINUTES = 15;
/** Bytes per WebRTC message; well under every browser's limit. */
export const CHUNK = 64 * 1024;

const enc = (s: string) => new TextEncoder().encode(s);

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A new random key, as the text that goes into the QR link. */
export function newKeyText(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function isKeyText(s: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(s);
}

export async function importKey(keyText: string): Promise<CryptoKey> {
  if (!isKeyText(keyText)) throw new Error("Ugyldig nøkkel");
  return crypto.subtle.importKey("raw", fromBase64Url(keyText) as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export interface Sealed {
  iv: Uint8Array;
  data: Uint8Array;
}

/**
 * Encrypts an image. The session id is bound in as extra data, so an image
 * cannot be moved from one session to another.
 */
export async function seal(key: CryptoKey, sessionId: string, plain: Uint8Array): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: enc(sessionId) as BufferSource }, key, plain as BufferSource)
  );
  return { iv, data };
}

export async function open(key: CryptoKey, sessionId: string, sealed: Sealed): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealed.iv as BufferSource, additionalData: enc(sessionId) as BufferSource },
      key,
      sealed.data as BufferSource
    )
  );
}

/** The phone's link in the QR code. */
export function sendLink(origin: string, sessionId: string, keyText: string): string {
  return `${origin}/bilder/send?id=${encodeURIComponent(sessionId)}#${keyText}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSessionId = (s: string | null | undefined): s is string => !!s && UUID.test(s);

/** Header sent before the chunks of one image over WebRTC. */
export interface ImageHeader {
  t: "img";
  id: string;
  iv: string;
  size: number;
}

export function isImageHeader(x: unknown): x is ImageHeader {
  const h = x as ImageHeader;
  return (
    !!h &&
    h.t === "img" &&
    typeof h.id === "string" &&
    h.id.length <= 64 &&
    typeof h.iv === "string" &&
    h.iv.length <= 32 &&
    Number.isInteger(h.size) &&
    h.size > 0 &&
    h.size <= MAX_INPUT_BYTES * 2
  );
}

/**
 * Puts the chunks of one image back together. Returns the finished image when
 * the last chunk has arrived, or null while more are expected.
 */
export class Assembler {
  private header: ImageHeader | null = null;
  private parts: Uint8Array[] = [];
  private received = 0;

  start(h: ImageHeader) {
    this.header = h;
    this.parts = [];
    this.received = 0;
  }

  add(chunk: Uint8Array): { header: ImageHeader; sealed: Sealed } | null {
    const h = this.header;
    if (!h) throw new Error("Bit uten hode");
    this.received += chunk.length;
    if (this.received > h.size) throw new Error("For mye data");
    this.parts.push(chunk);
    if (this.received < h.size) return null;
    const data = new Uint8Array(h.size);
    let at = 0;
    for (const p of this.parts) {
      data.set(p, at);
      at += p.length;
    }
    this.header = null;
    this.parts = [];
    return { header: h, sealed: { iv: fromBase64Url(h.iv), data } };
  }
}

export function chunks(data: Uint8Array, size = CHUNK): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += size) out.push(data.subarray(i, i + size));
  return out;
}
