import { describe, expect, it } from "vitest";
import {
  Assembler,
  chunks,
  fromBase64Url,
  importKey,
  isImageHeader,
  isKeyText,
  isSessionId,
  newKeyText,
  open,
  seal,
  sendLink,
  toBase64Url
} from "./imageTransfer";

const ID = "3f1c9b0e-5a4d-4b7e-9c2a-1d2e3f4a5b6c";

describe("imageTransfer", () => {
  it("round-trips base64url", () => {
    const b = crypto.getRandomValues(new Uint8Array(1000));
    expect(fromBase64Url(toBase64Url(b))).toEqual(b);
    expect(toBase64Url(new Uint8Array([251, 255]))).toBe("-_8");
  });

  it("makes 256-bit keys that fit in a link", () => {
    const k = newKeyText();
    expect(isKeyText(k)).toBe(true);
    expect(fromBase64Url(k)).toHaveLength(32);
    expect(newKeyText()).not.toBe(k);
  });

  it("encrypts and decrypts, and refuses another key or session", async () => {
    const key = await importKey(newKeyText());
    const plain = crypto.getRandomValues(new Uint8Array(5000));
    const sealed = await seal(key, ID, plain);
    expect(sealed.data).not.toEqual(plain);
    expect(await open(key, ID, sealed)).toEqual(plain);
    await expect(open(await importKey(newKeyText()), ID, sealed)).rejects.toBeTruthy();
    await expect(open(key, "annen-okt", sealed)).rejects.toBeTruthy();
    const tampered = { ...sealed, data: sealed.data.slice() };
    tampered.data[10] ^= 1;
    await expect(open(key, ID, tampered)).rejects.toBeTruthy();
  });

  it("keeps the key out of the part of the link servers see", () => {
    const k = newKeyText();
    const url = new URL(sendLink("https://legeassistent.no", ID, k));
    expect(url.hash).toBe(`#${k}`);
    expect(url.pathname + url.search).not.toContain(k);
    expect(url.searchParams.get("id")).toBe(ID);
    expect(isSessionId(ID)).toBe(true);
    expect(isSessionId("../x")).toBe(false);
  });

  it("splits and reassembles images", async () => {
    const key = await importKey(newKeyText());
    const sealed = await seal(key, ID, new Uint8Array(200_000).map((_, i) => i % 251));
    const header = { t: "img" as const, id: "a", iv: toBase64Url(sealed.iv), size: sealed.data.length };
    expect(isImageHeader(header)).toBe(true);
    expect(isImageHeader({ ...header, size: -1 })).toBe(false);
    const a = new Assembler();
    a.start(header);
    const parts = chunks(sealed.data);
    expect(parts.length).toBe(4);
    let done = null;
    for (const p of parts) done = a.add(p);
    expect(done!.sealed.data).toEqual(sealed.data);
    expect(done!.sealed.iv).toEqual(sealed.iv);
    a.start({ ...header, size: 10 });
    expect(() => a.add(new Uint8Array(11))).toThrow();
  });
});
