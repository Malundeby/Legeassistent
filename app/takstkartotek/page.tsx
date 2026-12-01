import Takstkartotek from "@/app/components/Takstkartotek";
import { SiteTop } from "@/app/components/SiteHeader";

export const metadata = {
  title: "Takstkartoteket"
};

export default function TakstkartotekPage() {
  return (
    <>
      <SiteTop />
      <main style={{ maxWidth: 1180, padding: "24px 24px 48px" }}>
        <Takstkartotek />
      </main>
    </>
  );
}
