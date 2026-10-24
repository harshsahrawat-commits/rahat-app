/**
 * Rahat's two web addresses (the owner, 24 October 2026, #201): the public
 * website at userahat.com and the product at app.userahat.com, both answered
 * by the one Vercel project. middleware.ts asks addressRedirect() first and
 * sends a request that arrived at the wrong address to the right one, keeping
 * its path and query.
 *
 * - userahat.com serves the website's six pages, in both designs, and
 *   /api/waitlist, where the website's form sends what a visitor typed: the
 *   form posts to the address it was opened on (WaitlistDialog), and the
 *   origin guard (lib/origin-guard.ts) rightly refuses a post that arrives
 *   anywhere else. Every other address there belongs to the product and goes
 *   to app.userahat.com for now only (307), so a page the website gains later
 *   is not held by a browser that remembered a permanent move.
 * - app.userahat.com sends the website's other five pages to userahat.com for
 *   good (308). Its front door, /, goes to /app (sign-in, or the person's home
 *   when signed in), not to the website: welcome emails say "open
 *   app.userahat.com". A school's admission form, opened from its printed QR
 *   code at app.userahat.com/apply/…, stays exactly where it is.
 * - www.userahat.com is forwarded by Vercel (a domain redirect), and here too
 *   should it ever arrive.
 * - Any other host, the laptop or a Preview, serves everything as before.
 *
 * Files (pictures, fonts, icons, robots.txt, sitemap.xml) never reach the
 * middleware (its matcher), so both addresses serve them, and a link preview
 * shared before the move still finds its picture.
 */

import { isWebsitePage, websiteAddressOf } from "@/lib/website-design";

export const WEBSITE_HOST = "userahat.com";
export const APP_HOST = "app.userahat.com";
export const WEBSITE_ORIGIN = `https://${WEBSITE_HOST}`;
export const APP_ORIGIN = `https://${APP_HOST}`;

// The one address of the product's that the website's own pages use.
const WAITLIST = "/api/waitlist";

export type AddressRedirect = { url: string; status: 307 | 308 };

/**
 * Where a request belongs when it arrived at the wrong address, or null when
 * it is in the right place. `host` is the request's Host header.
 */
export function addressRedirect(host: string | null, pathname: string, search: string): AddressRedirect | null {
  if (host === `www.${WEBSITE_HOST}`) return { url: `${WEBSITE_ORIGIN}${pathname}${search}`, status: 308 };

  if (host === WEBSITE_HOST) {
    // A phone page opened directly is sent on by middleware.ts, on this address.
    if (isWebsitePage(pathname) || pathname === WAITLIST || websiteAddressOf(pathname)) return null;
    return { url: `${APP_ORIGIN}${pathname}${search}`, status: 307 };
  }

  if (host === APP_HOST) {
    if (pathname === "/") return { url: `${APP_ORIGIN}/app${search}`, status: 307 };
    if (isWebsitePage(pathname)) return { url: `${WEBSITE_ORIGIN}${pathname}${search}`, status: 308 };
    const phonePageOf = websiteAddressOf(pathname);
    if (phonePageOf) return { url: `${WEBSITE_ORIGIN}${phonePageOf}${search}`, status: 307 };
  }

  return null;
}
