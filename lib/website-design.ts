/**
 * Which design of the public website a request gets.
 *
 * A phone gets a design of its own at the same address (the owner, 22 October
 * 2026): the server reads the device the browser reports and shows the phone
 * pages kept under /marketing/phone, a name the website already reserves, so no
 * school can be given it (lib/school/reserved-slugs.ts). Tablets, laptops and
 * desktops get the laptop design; an iPad reports itself as a Mac and gets it
 * too. Visitors never see /marketing/phone: opened directly, it sends them to
 * the address it belongs to.
 */

export const PHONE_PAGES = "/marketing/phone";

const WEBSITE_PAGES: ReadonlySet<string> = new Set(["/", "/meet-rahat", "/our-journey", "/trust", "/privacy", "/terms"]);

/** Whether this address is one of the website's six pages. */
export function isWebsitePage(pathname: string): boolean {
  return WEBSITE_PAGES.has(pathname);
}

/**
 * The phone page to show at this address, or null when the laptop design
 * applies or the address is not a website page. `deviceType` is what Next.js's
 * userAgent() reports: "mobile" for a phone, "tablet", or nothing for a computer.
 */
export function phonePageFor(pathname: string, deviceType: string | undefined): string | null {
  if (deviceType !== "mobile" || !isWebsitePage(pathname)) return null;
  return pathname === "/" ? PHONE_PAGES : `${PHONE_PAGES}${pathname}`;
}

/**
 * The website address a phone page belongs to, when someone opens
 * /marketing/phone/… directly; null for every other address, the website's
 * pictures under /marketing included.
 */
export function websiteAddressOf(pathname: string): string | null {
  if (pathname !== PHONE_PAGES && !pathname.startsWith(`${PHONE_PAGES}/`)) return null;
  const page = pathname.slice(PHONE_PAGES.length) || "/";
  return isWebsitePage(page) ? page : "/";
}
