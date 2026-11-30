import { MAX_INPUT_BYTES, MAX_SIDE } from "@/lib/imageTransfer";

/**
 * Prepares a photo on the phone before it is encrypted: turned the right way
 * up, shrunk to at most MAX_SIDE pixels and saved as a new JPEG. Drawing it
 * anew leaves out everything but the pixels, so GPS position, time, camera
 * and other metadata are gone.
 */
export async function prepareImage(file: File): Promise<Uint8Array> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("Bare bilder kan sendes.");
  if (file.size > MAX_INPUT_BYTES) throw new Error("Bildet er for stort.");

  const source = await decode(file);
  try {
    const w0 = source.width;
    const h0 = source.height;
    if (!w0 || !h0) throw new Error("Kunne ikke lese bildet.");
    const s = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * s));
    const h = Math.max(1, Math.round(h0 * s));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Kunne ikke behandle bildet.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("Kunne ikke behandle bildet.");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    if ("close" in source && typeof source.close === "function") source.close();
  }
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* older Safari: fall back to <img>, which also honours orientation */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("Kunne ikke lese bildet. Prøv JPEG eller PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
