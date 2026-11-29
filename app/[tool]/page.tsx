import type { Metadata } from "next";
import { resolveToolSlug, toolName } from "@/app/utils/toolRegistry";
import ToolView from "./ToolView";

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const { tool } = await params;
  const alias = resolveToolSlug(tool);
  const name = alias ? toolName(alias) : null;
  const clean = name?.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, "");
  return { title: clean ? `${clean} · Legeassistent` : "Fant ikke siden · Legeassistent" };
}

export default function ToolPage() {
  return <ToolView />;
}
