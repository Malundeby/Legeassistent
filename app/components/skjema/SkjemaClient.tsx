"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import PdfUtfyller from "./PdfUtfyller";
import EgenPdf from "./EgenPdf";

/**
 * Picks what /skjema shows from the address: a form (?url=) or the page for
 * opening your own PDF. Read in the browser, so the page itself can be served
 * ready-made from the CDN instead of being built for every visit.
 */
export default function SkjemaClient({ workerSrc, intro }: { workerSrc: string; intro: ReactNode }) {
  const params = useSearchParams();
  const url = params.get("url");
  const title = params.get("tittel") ?? undefined;

  if (!url) return <EgenPdf workerSrc={workerSrc}>{intro}</EgenPdf>;
  return <PdfUtfyller key={url} url={url} title={title} workerSrc={workerSrc} />;
}
