/**
 * Draws a doctor's stamp on a canvas with a worn rubber-stamp look: uneven ink,
 * patches where the ink did not take, and fine grain. The wear is the same every
 * time for the same text, so the preview and the PDF match. Browser only.
 */
import { inkHex, type Ink } from "./drawing";

/** Font size, line height, padding and frame width of a stamp, in PDF points at normal size. */
export const STAMP = { size: 9, line: 1.25, pad: 4, border: 1.2 };

const FONT = "Helvetica, Arial, sans-serif";

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidthPt(text: string, bold: boolean): number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * STAMP.size * 0.55;
  measureCtx.font = `${bold ? "700 " : ""}${STAMP.size}px ${FONT}`;
  return measureCtx.measureText(text).width;
}

/** Size of a stamp at normal size, in points. */
export function stampSizePt(text: string): { w: number; h: number } {
  const lines = text.split("\n");
  const textW = Math.max(...lines.map((l, i) => textWidthPt(l, i === 0)));
  const frame = 2 * (STAMP.pad + STAMP.border);
  return { w: textW + frame + 1.5, h: lines.length * STAMP.size * STAMP.line + frame };
}

/* ---- deterministic noise ---- */

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Draws the stamp to fill a canvas of wPt × hPt points at pxPerPt pixels per
 * point. `size` is the font size in points (it grows when the stamp is resized).
 */
export function renderStamp(text: string, ink: Ink, wPt: number, hPt: number, pxPerPt: number, size = STAMP.size, worn = true): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(wPt * pxPerPt));
  canvas.height = Math.max(1, Math.round(hPt * pxPerPt));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const k = size / STAMP.size;
  ctx.scale(pxPerPt, pxPerPt);
  const color = inkHex(ink);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  const bw = STAMP.border * k;
  ctx.lineWidth = bw;
  ctx.strokeRect(bw / 2, bw / 2, wPt - bw, hPt - bw);

  const lines = text.split("\n");
  const lineH = size * STAMP.line;
  const top = (hPt - lines.length * lineH) / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    ctx.font = `${i === 0 ? "700 " : ""}${size}px ${FONT}`;
    ctx.fillText(line, wPt / 2, top + i * lineH + size * 0.9);
  });

  if (worn) wear(ctx, canvas.width, canvas.height, pxPerPt / k, hashString(`${text}|${ink}`));
  return canvas;
}

/** Thins the ink like an old rubber stamp. `pxPerUnit` keeps the pattern the same at every zoom level. */
function wear(ctx: CanvasRenderingContext2D, w: number, h: number, pxPerUnit: number, seed: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let py = 0; py < h; py++) {
    const y = py / pxPerUnit;
    for (let px = 0; px < w; px++) {
      const i = (py * w + px) * 4 + 3;
      if (d[i] === 0) continue;
      const x = px / pxPerUnit;
      // Large patches where the stamp pressed lightly.
      const patch = valueNoise(x / 9, y / 9, seed) * 0.65 + valueNoise(x / 3.5, y / 3.5, seed + 7) * 0.35;
      const press = smoothstep(0.24, 0.58, patch);
      // Fine grain of the rubber and the paper.
      const grain = 0.66 + 0.34 * valueNoise(x / 0.9, y / 0.9, seed + 13);
      // Small specks with no ink.
      const speck = valueNoise(x / 0.45, y / 0.45, seed + 29) < 0.15 ? 0.15 : 1;
      const a = d[i] * (0.25 + 0.75 * press) * grain * speck * 0.93;
      d[i] = a < 0 ? 0 : a > 255 ? 255 : a;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** PNG bytes of the stamp, for the PDF. */
export async function stampPng(text: string, ink: Ink, wPt: number, hPt: number, size: number): Promise<Uint8Array> {
  const canvas = renderStamp(text, ink, wPt, hPt, 8, size);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("Kunne ikke lage stempelet.");
  return new Uint8Array(await blob.arrayBuffer());
}
