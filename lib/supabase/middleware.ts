import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { TEAM_CODE_SIGN_IN, TEAM_PASSWORD_SIGN_IN, TEAM_SIGN_IN } from "@/lib/feature-flags";
import { viaEntry } from "@/lib/redirects";
import {
  MARKER_COOKIE,
  applySessionPolicy,
  clearedCookie,
  isAuthCookieName,
  sessionPolicy,
} from "./session-cookies";

/**
 * Whether `pathname` is `prefix` itself or anything beneath it — never a path
 * that merely begins with the same letters (`/authors` is not under `/auth`).
 * The public list is how a page opts OUT of protection, so a loose match here
 * would quietly make a future `/auth-settings` or `/api-keys` page public.
 */
export function isUnderPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * The pages anyone may open. The product lives at the root under /[school]/…
 * (every staff page's address starts with its school, so any top-level path may
 * be a school), beside /parent and the /app entry redirector, so we protect by
 * EXCLUSION: everything that isn't a known public surface is protected.
 * Public = marketing pages, the auth pages + callback, schools' admission
 * forms under /apply, issued documents' check page under /check, and /api
 * (route handlers do their own auth and must never be redirected to sign-in).
 */
function isPublicPath(path: string): boolean {
  return (
    path === "/" ||
    path === "/meet-rahat" ||
    path === "/our-journey" ||
    path === "/trust" ||
    path === "/privacy" ||
    path === "/terms" ||
    path === "/sign-in" ||
    path === "/sign-up" ||
    path === TEAM_SIGN_IN ||
    path === TEAM_PASSWORD_SIGN_IN ||
    // The team's second step: its page sends a signed-out visitor to the
    // password page itself, and it is not a sign-in page a signed-in person
    // is moved on from, because they are signed in when they reach it.
    path === TEAM_CODE_SIGN_IN ||
    // A school's public admission form, opened from its QR code
    // (docs/admissions.md, step 3).
    isUnderPath(path, "/apply") ||
    // The check page for an issued document, opened from the QR along the
    // bottom of its pages: anyone, a bank or another school, may check it
    // (docs/documents.md, section 4, "The check page").
    isUnderPath(path, "/check") ||
    isUnderPath(path, "/auth") ||
    isUnderPath(path, "/api")
  );
}

/**
 * Where a signed-out visitor to a private page is sent: /sign-in, keeping the
 * full intended destination (query string included) so a deep link like
 * /app/classes/x?tab=marks survives the sign-in round trip, and saying why
 * when there is a reason to give.
 */
function signInAddress(request: NextRequest, why: string | null): URL {
  const url = request.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = "";
  if (why) url.searchParams.set("error", why);
  // /app is where every sign-in goes anyway, and where app.userahat.com/ sends
  // people (lib/site-address.ts), so it is not worth remembering.
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/app") url.searchParams.set("next", next);
  return url;
}

/**
 * Refresh the Supabase session on every request and (optionally) redirect
 * unauthenticated users away from protected routes. Called from the root
 * `middleware.ts`.
 *
 * The Supabase docs are emphatic: do not skip this. Without it, server
 * components see stale cookies after the access token rotates.
 *
 * `showPage`, when given, is the page shown at this address instead of the
 * one it names: the website's phone design (lib/website-design.ts). Every
 * response that lets the request through shows it, so a renewed session
 * travels with the phone page exactly as it does with any other.
 */
export async function updateSession(request: NextRequest, showPage?: URL) {
  const pass = () => (showPage ? NextResponse.rewrite(showPage, { request }) : NextResponse.next({ request }));
  // A deployment with no Supabase settings cannot tell who is asking. Every
  // Vercel Preview is one, on purpose (docs/operations.md, "Deployments": every
  // variable is scoped to Production). Making the client would throw, and a
  // throw here fails every page, so step aside: the public pages open, and
  // everything else goes to sign-in, as it would for a signed-out visitor.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return isPublicPath(request.nextUrl.pathname)
      ? pass()
      : NextResponse.redirect(signInAddress(request, null));
  }

  let response = pass();

  // "Remember device" (session-cookies.ts). Read ONCE, from what the
  // browser sent: whether this sign-in has outlived what the device was given
  // is a fact about the request, and must not change because a token refresh
  // below writes a newer marker.
  const now = Math.floor(Date.now() / 1000);
  const secure = request.nextUrl.protocol === "https:";
  const policy = sessionPolicy({ marker: request.cookies.get(MARKER_COOKIE)?.value, now });
  const sentNames = request.cookies.getAll().map((cookie) => cookie.name);

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          // A refresh keeps the life the device was given; without this the
          // library's 400-day default would quietly remember every device.
          const shaped = applySessionPolicy(cookiesToSet, {
            marker: request.cookies.get(MARKER_COOKIE)?.value,
            now,
            secure,
          });
          shaped.forEach(({ name, value }) => request.cookies.set(name, value));
          response = pass();
          shaped.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: getUser() (not getSession) — getUser revalidates the JWT
  // against the auth server, getSession just returns whatever's in the cookie.
  const {
    data: { user: sessionUser },
  } = await supabase.auth.getUser();

  // The sign-in has outlived what this device was given: 12 hours when it is
  // not remembered, 90 days when it is. End it here, for real: revoke it with
  // Supabase (best effort) and expire every cookie, so the next person at a
  // shared computer finds nothing. From here on the visitor is signed out.
  const ended = sessionUser && policy.expired ? (policy.remembered ? "remember_ended" : "session_ended") : null;
  if (ended) {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Unreachable Supabase must not keep a stale session alive in the browser.
    }
    // Whatever signOut managed, nothing downstream of this request (an /api
    // route passes through) may still see the session.
    sentNames.filter(isAuthCookieName).forEach((name) => request.cookies.delete(name));
    response = pass();
  }
  const user = ended ? null : sessionUser;
  const leftovers = user
    ? []
    : sentNames.filter((name) => name === MARKER_COOKIE || (ended !== null && isAuthCookieName(name)));
  const tidy = (res: NextResponse) => {
    // A signed-out browser keeps no marker: the next sign-in makes its own choice.
    leftovers.forEach((name) => {
      const { value, options } = clearedCookie(name);
      res.cookies.set(name, value, options);
    });
    return res;
  };

  // A session from before this shipped (or from an emailed link handled by an
  // older tab) has no marker. Treat it as un-remembered from now, and re-issue
  // its cookies without a life of their own straight away rather than at the
  // next refresh, up to an hour later.
  if (user && !policy.known && !request.cookies.get(MARKER_COOKIE)) {
    const current = request.cookies.getAll().filter((cookie) => isAuthCookieName(cookie.name) && cookie.value !== "");
    applySessionPolicy(
      current.map(({ name, value }) => ({ name, value, options: { path: "/", sameSite: "lax" } })),
      { marker: undefined, now, secure },
    ).forEach(({ name, value, options }) => response.cookies.set(name, value, options));
  }

  // Route guards (see isPublicPath). A signed-in user hitting a [school] slug
  // they don't belong to is handled by the layout, which shows a not-found
  // view; nothing here looks a school up.
  const path = request.nextUrl.pathname;
  const isProtected = !isPublicPath(path);
  const isAuthPage =
    path === "/sign-in" || path === "/sign-up" || path === TEAM_SIGN_IN || path === TEAM_PASSWORD_SIGN_IN;

  if (isProtected && !user) {
    // Say why, when it was us who signed them out a moment ago. A remembered
    // device whose 90 days ran out arrives already signed out (its cookies
    // expired by themselves) with only the old marker to show for it.
    const why = ended ?? (policy.known && policy.remembered && policy.expired ? "remember_ended" : null);
    return tidy(NextResponse.redirect(signInAddress(request, why)));
  }

  // A signed-in teacher has no use for the sign-in or sign-up page. A `next`
  // that arrived with them is handed to /app, which knows their school and
  // decides whether to honour it (see destinationFor); going to it directly is
  // how /sign-in?next=/login ended on "Page not found". No lookup happens here.
  if (isAuthPage && user) {
    const dest = viaEntry(request.nextUrl.searchParams.get("next"));
    const redirectResponse = NextResponse.redirect(new URL(dest, request.url));
    // getUser() may have rotated the session during this request. The new
    // cookies were written to `response`; a fresh redirect response does not
    // carry them, and dropping a rotated refresh token signs the person out.
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }

  return tidy(response);
}
