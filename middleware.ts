import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { crossSiteOrigin } from "@/lib/origin-guard";

// The methods that can change something. A cross-site GET is not a write, and
// the app's own navigations must never meet this check.
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The API surface, matched exactly: `/api` itself and anything beneath it —
 * never a page route that merely begins with those four letters. */
function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

export async function middleware(request: NextRequest) {
  // Origin guard (defense in depth): a cross-site write to an API route is
  // refused before the session is touched. `SameSite=Lax` on the Supabase
  // cookies already blocks the cookie-bearing version of this — that layer
  // stays the library's, untouched here; this is the explicit second one.
  // Everything else falls straight through to the session refresh.
  if (
    UNSAFE_METHODS.has(request.method) &&
    isApiPath(request.nextUrl.pathname) &&
    crossSiteOrigin(request.headers.get("origin"), request.headers.get("host"))
  ) {
    return NextResponse.json({ ok: false, error: "invalid_request" }, { status: 403 });
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon, og-image, apple-touch-icon, icon (static assets)
     * - public files (images, etc.) — anything with a file extension
     */
    "/((?!_next/static|_next/image|favicon.ico|og-image.jpg|apple-touch-icon.png|icon-512.png|robots.txt|sitemap.xml|.*\\.).*)",
  ],
};
