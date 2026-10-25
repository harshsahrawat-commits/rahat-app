import { NextResponse, userAgent, type NextRequest } from "next/server";
import { isUnderPath, updateSession } from "@/lib/supabase/middleware";
import { POLICY_HEADER, contentSecurityPolicy, makeNonce } from "@/lib/content-security-policy";
import { crossSiteOrigin } from "@/lib/origin-guard";
import { addressRedirect } from "@/lib/site-address";
import { isWebsitePage, phonePageFor, websiteAddressOf } from "@/lib/website-design";

// The methods that can change something. A cross-site GET is not a write, and
// the app's own navigations must never meet this check.
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The API surface, matched exactly: `/api` itself and anything beneath it —
 * never a page route that merely begins with those four letters. */
function isApiPath(pathname: string): boolean {
  return isUnderPath(pathname, "/api");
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

  // The website lives at userahat.com and the product at app.userahat.com: a
  // request that arrived at the other one is sent on (lib/site-address.ts).
  const path = request.nextUrl.pathname;
  const moved = addressRedirect(request.headers.get("host"), path, request.nextUrl.search);
  if (moved) return NextResponse.redirect(moved.url, moved.status);

  // The website's phone pages are shown only behind the website's own
  // addresses; opened directly, they send the visitor to the one they belong to.
  const address = websiteAddressOf(path);
  if (address) {
    const url = request.nextUrl.clone();
    url.pathname = address;
    return NextResponse.redirect(url);
  }

  // The browser's script rule, on trial (lib/content-security-policy.ts). The
  // website's pages are built ahead of any visit and cannot carry a stamp. The
  // request carries the rule too, because that is where Next.js finds the stamp
  // to put on the scripts of a page it renders now.
  const policy = contentSecurityPolicy({
    nonce: isWebsitePage(path) ? null : makeNonce(),
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    development: process.env.NODE_ENV === "development",
  });
  request.headers.set(POLICY_HEADER, policy);
  // Next.js reads the stamp from an enforced policy first, so one that came
  // with the request must not stand in for this one.
  request.headers.delete("Content-Security-Policy");

  // A phone gets the website's phone design at the same address (lib/website-design.ts).
  const phonePage = phonePageFor(path, userAgent(request).device.type);
  const response = await updateSession(request, phonePage ? new URL(phonePage + request.nextUrl.search, request.url) : undefined);
  response.headers.set(POLICY_HEADER, policy);
  // The same address answers a phone and a computer differently, so a shared
  // cache must keep the two apart. Next.js 15.5 sets the Vary of its own pages
  // itself (next/dist/build/templates/app-page.js), so `next start` drops this;
  // Vercel's cache does not depend on it, because this runs before that cache
  // and each design is kept under its own path.
  if (isWebsitePage(path)) response.headers.set("Vary", "User-Agent");
  return response;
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
