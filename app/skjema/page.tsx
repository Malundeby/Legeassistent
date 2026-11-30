import type { Metadata } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import { version as pdfjsVersion } from "pdfjs-dist/package.json";
import PdfUtfyller from "@/app/components/skjema/PdfUtfyller";
import EgenPdf from "@/app/components/skjema/EgenPdf";
import { pdfFetchUrl, pdfWorkerSrc } from "@/app/utils/pdfSkjema";

export const metadata: Metadata = {
  title: "Fyll ut skjema · Legeassistent",
  robots: { index: false },
};

export default async function SkjemaPage({
  searchParams,
}: {
  searchParams: Promise<{
    url?: string | string[];
    tittel?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const url = Array.isArray(params.url) ? params.url[0] : params.url;
  const title = Array.isArray(params.tittel) ? params.tittel[0] : params.tittel;

  if (!url) {
    return (
      <EgenPdf workerSrc={pdfWorkerSrc(pdfjsVersion)}>
        <header>
          <h1>Fyll ut og signer PDF</h1>
          <p>
            Åpne din egen PDF her, eller trykk på et skjema i fanene{" "}
            <Link href="/?fane=verktoy" style={{ color: "var(--primary-dark)" }}>
              Verktøy
            </Link>, Pasientinformasjon eller
            Oversikter.
          </p>
        </header>
      </EgenPdf>
    );
  }

  // Start fetching the PDF while the page's JavaScript is still loading.
  const source = pdfFetchUrl(url, "");
  if (source) preload(source, { as: "fetch", crossOrigin: "anonymous" });

  return (
    <PdfUtfyller
      key={url}
      url={url}
      title={title}
      workerSrc={pdfWorkerSrc(pdfjsVersion)}
    />
  );
}
