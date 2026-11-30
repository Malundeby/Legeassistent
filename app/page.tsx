import ToolHub from "./components/ToolHub";
import FeedbackButton from "./components/FeedbackButton";
import Logo from "./components/Logo";
import PdfWarmup from "./components/PdfWarmup";
import { Julelys, Snofall } from "./components/Julepynt";

export default function HomePage() {
  return (
    <main>
      <header>
        <Julelys />
        <div className="header-title-row">
          <Logo size={36} />
          <h1>Legeassistent</h1>
          <span className="beta-badge">Under utvikling</span>
          <div className="header-account" data-account-slot />
        </div>
      </header>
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
