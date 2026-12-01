"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import Logo from "./Logo";
import { Julelys } from "./Julepynt";

/** Sent on window when the logo is clicked on the start page; ToolHub opens Lenker. */
export const GO_START_EVENT = "legeassistent:start";

/**
 * The top bar with logo and name. Clicking the logo or the name always leads
 * back to the start page with the Lenker tab open.
 *
 * `heading`: the name is the page's <h1> (start page and tool pages). Other
 * pages have their own <h1>, so there the name is plain text.
 * `compact`: lower bar, for pages where the content needs the height.
 */
export default function SiteHeader({
  heading = false,
  compact = false,
}: {
  heading?: boolean;
  compact?: boolean;
}) {
  const pathname = usePathname();

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // Let ctrl/cmd/shift click open a new tab or window as usual.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (pathname !== "/") return;
    // Already on the start page: the page doesn't reload, so tell ToolHub.
    e.preventDefault();
    window.dispatchEvent(new Event(GO_START_EVENT));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const Name = heading ? "h1" : "span";

  return (
    <header className={`site-header${compact ? " compact" : ""}`}>
      <Julelys />
      <div className="header-title-row">
        <Link href="/" className="site-home" onClick={onClick} title="Til start (Lenker)">
          <Logo size={compact ? 30 : 36} />
          <Name className="site-name">Legeassistent</Name>
        </Link>
        <span className="beta-badge">Under utvikling</span>
        <div className="header-account" data-account-slot />
      </div>
    </header>
  );
}

/** The top bar for pages that don't have it inside their own <main>. */
export function SiteTop({ compact = true }: { compact?: boolean }) {
  return (
    <div className="site-top">
      <SiteHeader compact={compact} />
    </div>
  );
}
