"use client";

import { useParams, notFound } from "next/navigation";
import { useEffect, useMemo } from "react";
import ToolHub from "../components/ToolHub";
import SiteHeader from "../components/SiteHeader";
import { resolveToolSlug, toolAliasExists } from "@/app/utils/toolRegistry";
import { trackOpen } from "@/app/utils/trackEvent";

export default function ToolView() {
  const params = useParams();
  const toolSlug = (params.tool as string)?.toLowerCase();

  const toolInfo = useMemo(() => {
    return resolveToolSlug(toolSlug);
  }, [toolSlug]);

  const toolExists = useMemo(() => {
    return toolInfo ? toolAliasExists(toolInfo) : false;
  }, [toolInfo]);

  useEffect(() => {
    if (toolSlug && toolExists) trackOpen({ slug: toolSlug });
  }, [toolSlug, toolExists]);

  if (!toolInfo || !toolExists) {
    notFound();
  }

  return (
    <main>
      <SiteHeader heading />
      <ToolHub
        initialTool={toolInfo.type === "score" ? toolInfo.id : undefined}
        initialCalc={toolInfo.type === "calc" ? toolInfo.id : undefined}
        initialTab="tools"
        noSectionBackground
      />
      <p className="footer-note">
        Ingen pasientdata lagres. Resultater kan kopieres direkte inn i journal.
      </p>
    </main>
  );
}
