"use client";

import { useEffect } from "react";
import { pdfWorkerSrc } from "@/app/utils/pdfSkjema";

/**
 * When the front page is idle, fetch pdf.js and its worker in the background,
 * so the first form a user opens does not wait for them. Skipped when the user
 * has asked to save data or is on a slow connection.
 */
export default function PdfWarmup() {
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? "")) return;

    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      import("pdfjs-dist/legacy/build/pdf.mjs")
        .then((pdfjs) => fetch(pdfWorkerSrc(pdfjs.version), { priority: "low" } as RequestInit))
        .catch(() => undefined);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const timer = window.setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(warm, { timeout: 5000 }) : warm()), 3000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return null;
}
