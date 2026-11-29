import type { Metadata } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import { version as pdfjsVersion } from "pdfjs-dist/package.json";
import PdfUtfyller from "@/app/components/skjema/PdfUtfyller";
import { pdfFetchUrl, pdfWorkerSrc } from "@/app/utils/pdfSkjema";

export const metadata: Metadata = {
  title: "Fyll ut skjema · Legeassistent",
  robots: { index: false }
};

export default async function SkjemaPage({
  searchParams
}: {
  searchParams: Promise<{ url?: string | string[]; tittel?: string | string[] }>;
}) {
  const params = await searchParams;
  const url = Array.isArray(params.url) ? params.url[0] : params.url;
  const title = Array.isArray(params.tittel) ? params.tittel[0] : params.tittel;

  if (!url) {
    return (
      <main>
        <header>
          <h1>Fyll ut skjema</h1>
          <p>Ingen PDF er valgt.</p>
        </header>
        <div className="section" style={{ marginTop: 20 }}>
          <p style={{ marginTop: 0 }}>
            Trykk på et PDF skjema i fanene Verktøy, Pasientinformasjon eller Oversikter. Da åpnes det her,
            klart til utfylling, signering og utskrift.
          </p>
          <p style={{ marginBottom: 0 }}>
            <Link href="/?fane=verktoy" className="cta-link">
              Gå til Verktøy
            </Link>
          </p>
        </div>
      </main>
    );
  }

  // Start fetching the PDF while the page's JavaScript is still loading.
  const source = pdfFetchUrl(url, "");
  if (source) preload(source, { as: "fetch", crossOrigin: "anonymous" });

  return <PdfUtfyller key={url} url={url} title={title} workerSrc={pdfWorkerSrc(pdfjsVersion)} />;
}
