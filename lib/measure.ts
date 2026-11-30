/**
 * Helpers for the image viewer in the Bilder tab: zoom and the measuring ruler.
 * All points are in image pixels (the photo's own size), so measurements stay
 * the same whatever the zoom.
 */

export type Pt = { x: number; y: number };
export type Line = { id: string; a: Pt; b: Pt };
/** A line drawn over something of known length, e.g. a ruler held next to a wound. */
export type Calibration = { line: Line; mm: number };
export type View = { s: number; tx: number; ty: number };

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 16;

export const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

/** Millimetres per image pixel, or null without a usable calibration. */
export function mmPerPx(cal: Calibration | null): number | null {
  if (!cal || !(cal.mm > 0)) return null;
  const d = dist(cal.line.a, cal.line.b);
  return d >= 2 ? cal.mm / d : null;
}

const nb = (n: number, decimals: number) =>
  n.toLocaleString("nb-NO", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** "8,5 mm", "4,2 cm", or "245 px" when the picture has not been calibrated. */
export function formatLength(px: number, perPx: number | null): string {
  if (perPx == null) return `${Math.round(px)} px`;
  const mm = px * perPx;
  if (mm < 100) return `${nb(mm, 1)} mm`;
  return `${nb(mm / 10, 1)} cm`;
}

/** Parses "10", "10,5" or "1.5 cm" as millimetres. */
export function parseMm(text: string): number | null {
  const m = text.trim().toLowerCase().replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*(mm|cm)?$/);
  if (!m) return null;
  const v = parseFloat(m[1]) * (m[2] === "cm" ? 10 : 1);
  return v > 0 && v < 10000 ? v : null;
}

/** The view that fits the whole picture in the stage, centred. */
export function fitView(imgW: number, imgH: number, stageW: number, stageH: number, pad = 16): View {
  const s = Math.min((stageW - pad * 2) / imgW, (stageH - pad * 2) / imgH);
  const sc = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, s));
  return { s: sc, tx: (stageW - imgW * sc) / 2, ty: (stageH - imgH * sc) / 2 };
}

/** Zooms by `factor`, keeping the stage point (cx, cy) still under the cursor. */
export function zoomAt(v: View, factor: number, cx: number, cy: number): View {
  const s = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.s * factor));
  const k = s / v.s;
  return { s, tx: cx - (cx - v.tx) * k, ty: cy - (cy - v.ty) * k };
}

/** Stage point to image point. */
export const toImage = (v: View, x: number, y: number): Pt => ({ x: (x - v.tx) / v.s, y: (y - v.ty) / v.s });

export const clampPt = (p: Pt, w: number, h: number): Pt => ({
  x: Math.max(0, Math.min(w, p.x)),
  y: Math.max(0, Math.min(h, p.y))
});
