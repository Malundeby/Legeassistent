import type { Metadata } from "next";

export const metadata: Metadata = { title: "Nytt passord · Legeassistent" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
