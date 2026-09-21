import type { SerializeOptions } from "cookie";

/**
 * "Remember this device": how long a sign-in lasts on one browser.
 *
 * @supabase/ssr writes every session cookie with a 400-day life and ignores
 * `cookieOptions.maxAge` (it sets the default back after spreading ours), so
 * out of the box every device is remembered for over a year, including the
 * shared computer in the staff room. This module is the one place that decides
 * a session cookie's life instead, and every writer of those cookies calls it:
 * lib/supabase/client.ts (the browser), server.ts (actions and route handlers)
 * and middleware.ts (token refresh). If one of them skipped it, a routine token
 * refresh would quietly turn an un-remembered device into a remembered one.
 * writers.test.ts holds that list.
 *
 *   Ticked    — stay signed in on this device for 90 days, then one fresh code.
 *   Unticked  — cookies with no expiry, so they go when the browser closes, AND
 *               a 12-hour limit: phones, and browsers set to "continue where you
 *               left off", never really close.
 *
 * The choice travels in a small cookie of our own, the marker: `r.<seconds>` or
 * `s.<seconds>`, remembered or not and when the sign-in happened. It is not a
 * credential and is not signed. What it guards against is the NEXT person at a
 * shared computer, not the person who owns the cookie: they can edit it only to
 * keep their own session longer, and they hold that session already.
 *
 * All times here are whole seconds since 1970.
 */

export const MARKER_COOKIE = "rahat-device";
export const REMEMBER_DAYS = 90;
export const REMEMBER_SECONDS = REMEMBER_DAYS * 24 * 60 * 60;
export const UNREMEMBERED_HOURS = 12;
export const UNREMEMBERED_SECONDS = UNREMEMBERED_HOURS * 60 * 60;

// The marker has to outlive what it describes: when a remembered device's 90
// days are up, the session cookies expire by themselves and the marker is what
// lets the sign-in page say why. 400 days is the longest a browser will keep.
const MARKER_KEEP_SECONDS = 400 * 24 * 60 * 60;
// A device clock a little ahead of the server's is normal; a marker far in the
// future is nonsense and is treated as missing.
const CLOCK_SKEW_SECONDS = 300;

export type Marker = { remembered: boolean; issuedAt: number };

// The same shape @supabase/ssr hands its cookie writers.
type CookieOptions = Partial<SerializeOptions>;
export type CookieToSet = { name: string; value: string; options?: CookieOptions };

export function encodeMarker(marker: Marker): string {
  return `${marker.remembered ? "r" : "s"}.${marker.issuedAt}`;
}

export function parseMarker(raw: string | undefined | null): Marker | null {
  const match = /^([rs])\.(\d{9,11})$/.exec(raw ?? "");
  if (!match) return null;
  return { remembered: match[1] === "r", issuedAt: Number(match[2]) };
}

export type SessionPolicy = {
  /** False for a marker that is missing, unreadable or dated in the future. */
  known: boolean;
  remembered: boolean;
  issuedAt: number;
  /** The sign-in is older than this device is allowed to keep it. */
  expired: boolean;
  /** What a session cookie gets: seconds left when remembered, none at all (a session cookie) otherwise. */
  maxAge: number | undefined;
};

export function sessionPolicy({ marker, now }: { marker: string | undefined | null; now: number }): SessionPolicy {
  const parsed = parseMarker(marker);
  if (!parsed || parsed.issuedAt > now + CLOCK_SKEW_SECONDS) {
    return { known: false, remembered: false, issuedAt: now, expired: false, maxAge: undefined };
  }
  const age = Math.max(0, now - parsed.issuedAt);
  const limit = parsed.remembered ? REMEMBER_SECONDS : UNREMEMBERED_SECONDS;
  const expired = age > limit;
  return {
    known: true,
    remembered: parsed.remembered,
    issuedAt: parsed.issuedAt,
    expired,
    maxAge: parsed.remembered && !expired ? limit - age : undefined,
  };
}

/** Any cookie @supabase/ssr owns: the session (whole or in `.0`, `.1` chunks) and the PKCE verifier. */
export function isAuthCookieName(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+|-code-verifier)?$/.test(name);
}

/** The session itself, not the verifier: writing one of these means someone is, or stays, signed in. */
export function isSessionCookieName(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

function isDeletion(cookie: CookieToSet): boolean {
  return cookie.value === "" || cookie.options?.maxAge === 0;
}

export function markerCookie(marker: Marker, secure: boolean): CookieToSet {
  const options: CookieOptions = { path: "/", sameSite: "lax", secure };
  // An un-remembered marker goes when the browser closes, like the session it
  // describes; if the browser brings the session back, it brings this back too.
  if (marker.remembered) options.maxAge = MARKER_KEEP_SECONDS;
  return { name: MARKER_COOKIE, value: encodeMarker(marker), options };
}

export function clearedCookie(name: string): CookieToSet {
  return { name, value: "", options: { path: "/", maxAge: 0 } };
}

/**
 * Give a batch of cookies from @supabase/ssr the life this device is allowed.
 *
 * `choice` is the tick box, passed only by the sign-in that has just succeeded;
 * a token refresh passes nothing and the device keeps what it was given. A
 * session written with no usable marker (the first request after this shipped,
 * a sign-in through an emailed link, a marker that has run out) starts a new,
 * un-remembered one: the safe default is the short one.
 *
 * Deletions pass through untouched, and so does any cookie that is not ours.
 */
export function applySessionPolicy(
  cookies: CookieToSet[],
  { marker, choice, now, secure }: { marker: string | undefined | null; choice?: boolean; now: number; secure: boolean },
): CookieToSet[] {
  const writesSession = cookies.some((cookie) => isSessionCookieName(cookie.name) && !isDeletion(cookie));
  const current = sessionPolicy({ marker, now });

  let fresh: Marker | null = null;
  if (writesSession) {
    if (choice !== undefined) fresh = { remembered: choice, issuedAt: now };
    else if (!current.known || current.expired) fresh = { remembered: false, issuedAt: now };
  }
  const policy = fresh ? sessionPolicy({ marker: encodeMarker(fresh), now }) : current;

  const shaped = cookies.map((cookie) => {
    if (!isAuthCookieName(cookie.name) || isDeletion(cookie)) return cookie;
    const options: CookieOptions = { ...cookie.options };
    delete options.maxAge;
    delete options.expires;
    if (policy.maxAge !== undefined) options.maxAge = policy.maxAge;
    return { ...cookie, options };
  });

  return fresh ? [...shaped, markerCookie(fresh, secure)] : shaped;
}
