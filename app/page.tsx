import ToolHub from "./components/ToolHub";
import FeedbackButton from "./components/FeedbackButton";
import SiteHeader from "./components/SiteHeader";
import PdfWarmup from "./components/PdfWarmup";
import { Snofall } from "./components/Julepynt";

export default function HomePage() {
  return (
    <main>
      <SiteHeader heading />
      <ToolHub />
      <p className="footer-note">
        Ingen pasientdata lagres. Resultater kan kopieres direkte inn i journal.
      </p>
      <FeedbackButton />
      <PdfWarmup />
      <Snofall />
    </main>
  );
}
