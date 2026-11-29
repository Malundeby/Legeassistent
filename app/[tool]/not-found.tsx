import Link from "next/link";
import Logo from "../components/Logo";
import { listToolLinks } from "@/app/utils/toolRegistry";

export default function NotFound() {
  const tools = listToolLinks();
  return (
    <main>
      <header>
        <div className="header-title-row">
          <Logo size={36} />
          <h1>Fant ikke siden</h1>
        </div>
        <p>Adressen finnes ikke. Kanskje du lette etter et av verktøyene under.</p>
      </header>
      <div className="section" style={{ marginTop: 20 }}>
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
