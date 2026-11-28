"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useProfile } from "./useProfile";

const HIDDEN_ON = ["/login", "/signup", "/glemt-passord", "/nytt-passord"];

/**
 * "Logg inn" for visitors; a link to the profile page and "Logg ut" for users.
 * Pages with a top header have a slot for it ([data-account-slot]); there it
 * sits inside the header, elsewhere above the page.
 */
export default function AccountBar() {
  const pathname = usePathname();
  // undefined until we know, so the bar doesn't flicker between states.
  const { user, name } = useProfile();
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setSlot(document.querySelector<HTMLElement>("[data-account-slot]"));
  }, [pathname]);

  if (user === undefined || HIDDEN_ON.includes(pathname)) return null;

  const place = (content: ReactNode) =>
    slot && slot.isConnected ? (
      createPortal(<div className="account-bar in-header">{content}</div>, slot)
    ) : (
      <div className="account-bar">{content}</div>
    );

  if (!user) return place(<Link href="/login">Logg inn</Link>);

  async function handleSignOut() {
    const { createClient } = await import("@/lib/supabase/client");
    await createClient().auth.signOut();
    // Full reload so the link page switches back to the anonymous version.
    window.location.assign("/");
  }

  const label = name || user.email || "Profil";

  return place(
    <>
      <Link href="/profil" className="account-profile" title="Profil og innstillinger">
        <span className="account-avatar" aria-hidden="true">
          {label.trim().charAt(0).toUpperCase()}
        </span>
        <span className="account-email">{label}</span>
      </Link>
      <button type="button" onClick={handleSignOut}>
        Logg ut
      </button>
    </>
  );
}
