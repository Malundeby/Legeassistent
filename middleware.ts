import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

// Only pages need the session refreshed here. API routes read the cookie
// themselves, and files (forms, pdf.js, data) never depend on who is logged
// in, so they skip the middleware and its call to Supabase entirely.
export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|pdfs/|pdfjs/|icons/|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|pdf|json|mjs|js|css|txt|woff2?)$).*)",
  ],
};
