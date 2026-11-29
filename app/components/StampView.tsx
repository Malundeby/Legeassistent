"use client";

import { useEffect, useMemo, useState } from "react";
import { type Ink } from "@/lib/drawing";
import { STAMP, renderStamp, stampSizePt } from "@/lib/stampImage";

export { STAMP };

/**
 * A doctor's stamp: a framed block of centred lines, the first in bold, with a
 * worn rubber-stamp look. Used on the profile page as a preview and on PDF forms.
 * `pxPerPt` and `scale` set the size; with `fill` it fills its box instead.
 */
export default function StampView({
  text,
  ink,
  pxPerPt = 96 / 72,
  scale = 1,
  fill = false
}: {
  text: string;
  ink: Ink;
  pxPerPt?: number;
  scale?: number;
  fill?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const k = pxPerPt * scale;
  const res = Math.min(10, Math.max(3, Math.ceil(k * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1))));
  const size = useMemo(() => (mounted ? stampSizePt(text) : null), [mounted, text]);
  const src = useMemo(() => {
    if (!mounted || !size) return "";
    return renderStamp(text, ink, size.w, size.h, res).toDataURL("image/png");
  }, [mounted, size, text, ink, res]);
  if (!size || !src) return <span className="stamp-view" aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="stamp-view"
      src={src}
      alt={text.replace(/\n/g, ", ")}
      draggable={false}
      style={fill ? { width: "100%", height: "100%" } : { width: `${size.w * k}px`, height: `${size.h * k}px` }}
    />
  );
}

export const STAMP_CSS = `
.stamp-view{display:inline-block;vertical-align:top;user-select:none}
`;
