import TakstQuiz from "@/app/components/TakstQuiz";
import { SiteTop } from "@/app/components/SiteHeader";

export const metadata = {
  title: "Takstquiz | Legeassistent",
  description: "Test deg selv på takstkoder for helsesekretærer.",
};

export default function QuizPage() {
  return (
    <>
      <SiteTop />
      <main>
        <TakstQuiz />
      </main>
    </>
  );
}
