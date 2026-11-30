import type { Metadata } from "next";
import BildeSender from "@/app/components/bilder/BildeSender";

export const metadata: Metadata = {
  title: "Send bilder · Legeassistent",
  robots: { index: false, follow: false },
  referrer: "no-referrer"
};

export default function SendBilderPage() {
  return <BildeSender />;
}
