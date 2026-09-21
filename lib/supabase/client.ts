import { createBrowserClient } from "@supabase/ssr";
import { parse, serialize } from "cookie";
import type { Database } from "./database.types";
import { MARKER_COOKIE, applySessionPolicy, type CookieToSet } from "./session-cookies";

// The "Remember this device" tick box, handed over by the sign-in form just
// before it checks the code, and used by the one cookie write that follows.
let rememberChoice: boolean | undefined;

/**
 * Tell the next successful sign-in in this tab whether to remember the device.
 * Pass `undefined` to withdraw it (the code was refused; nobody signed in).
 */
export function rememberNextSignIn(choice: boolean | undefined) {
  rememberChoice = choice;
}

/**
 * The browser's cookie jar, with every write given the life this device is
 * allowed (see session-cookies.ts). These two functions are what @supabase/ssr
 * would have used by default, plus that one step. The policy is read at WRITE
 * time, never when the client is made: createBrowserClient keeps one client for
 * the life of the page, and the choice arrives after it exists.
 */
const browserCookies = {
  getAll() {
    if (typeof document === "undefined") return [];
    const parsed = parse(document.cookie);
    return Object.keys(parsed).map((name) => ({ name, value: parsed[name] ?? "" }));
  },
  setAll(cookiesToSet: CookieToSet[]) {
    if (typeof document === "undefined") return;
    const shaped = applySessionPolicy(cookiesToSet, {
      marker: parse(document.cookie)[MARKER_COOKIE],
      choice: rememberChoice,
      now: Math.floor(Date.now() / 1000),
      secure: window.location.protocol === "https:",
    });
    // Used once. A later token refresh must not restart the 90 days.
    if (shaped.some((cookie) => cookie.name === MARKER_COOKIE)) rememberChoice = undefined;
    shaped.forEach(({ name, value, options }) => {
      document.cookie = serialize(name, value, options);
    });
  },
};

/**
 * Supabase client for use in Client Components. Stores the session in
 * cookies (via @supabase/ssr) so the same session is visible to both the
 * browser and the server.
 */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookies: browserCookies },
  );
}
