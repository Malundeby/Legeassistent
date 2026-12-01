import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { version as pdfjsVersion } from "pdfjs-dist/package.json";
import { SiteTop } from "@/app/components/SiteHeader";
import SkjemaClient from "@/app/components/skjema/SkjemaClient";
import { pdfWorkerSrc } from "@/app/utils/pdfSkjema";

export const metadata: Metadata = {
  title: "Fyll ut skjema · Legeassistent",
  robots: { index: false },
};

/**
 * Starts downloading the form while the page's JavaScript is still loading.
 * Same rules as pdfFetchUrl: our own files directly, other https addresses
 * through /api/pdf, anything else not at all.
 */
const PRELOAD_SCRIPT = `(function(){try{var u=new URLSearchParams(location.search).get("url");if(!u)return;u=u.trim();var s=null;
if(u.charAt(0)==="/"&&u.charAt(1)!=="/"&&u.charAt(1)!=="\\\\")s=u;else{var p=new URL(u);if(p.origin===location.origin)s=p.pathname+p.search;else if(p.protocol==="https:")s="/api/pdf?url="+encodeURIComponent(p.toString());}
if(!s)return;var l=document.createElement("link");l.rel="preload";l.as="fetch";l.crossOrigin="anonymous";l.href=s;document.head.appendChild(l);}catch(e){}})();`;

export default function SkjemaPage() {
  const workerSrc = pdfWorkerSrc(pdfjsVersion);
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: PRELOAD_SCRIPT }} />
      <SiteTop />
      <Suspense fallback={null}>
        <SkjemaClient
          workerSrc={workerSrc}
          intro={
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
          }
        />
      </Suspense>
    </>
  );
}
