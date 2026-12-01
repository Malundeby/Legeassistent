import Link from "next/link";
import SiteHeader from "../components/SiteHeader";
import { listToolLinks } from "@/app/utils/toolRegistry";

export default function NotFound() {
  const tools = listToolLinks();
  return (
    <main>
      <SiteHeader />
      <div className="section" style={{ marginTop: 20 }}>
        <h1 style={{ fontSize: 26, marginBottom: 6 }}>Fant ikke siden</h1>
        <p style={{ margin: "0 0 16px" }}>Adressen finnes ikke. Kanskje du lette etter et av verktøyene under.</p>
        <p style={{ margin: "0 0 20px" }}>
          <Link href="/" className="cta-link">
            ← Til forsiden
          </Link>
        </p>
        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Kalkulatorer og skåringsverktøy</h2>
        <div className="notfound-tools">
          {tools.map((t) => (
            <Link key={t.slug} href={`/${t.slug}`}>
              {t.name}
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
