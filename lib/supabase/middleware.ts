import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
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
 * Refresh the Supabase session on every request and (optionally) redirect
 * unauthenticated users away from protected routes. Called from the root
 * `middleware.ts`.
 *
 * The Supabase docs are emphatic: do not skip this. Without it, server
 * components see stale cookies after the access token rotates.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // "Remember this device" (session-cookies.ts). Read ONCE, from what the
  // browser sent: whether this sign-in has outlived what the device was given
  // is a fact about the request, and must not change because a token refresh
  // below writes a newer marker.
  const now = Math.floor(Date.now() / 1000);
  const secure = request.nextUrl.protocol === "https:";
  const policy = sessionPolicy({ marker: request.cookies.get(MARKER_COOKIE)?.value, now });
  const sentNames = request.cookies.getAll().map((cookie) => cookie.name);

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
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
          response = NextResponse.next({ request });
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
    response = NextResponse.next({ request });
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

  // Route guards. The product now lives at the root under /[school]/… (ADR 0007)
  // plus the /app entry redirector, so we protect by EXCLUSION: everything that
  // isn't a known public surface is protected. Public = marketing pages, the
  // auth pages + callback, and /api (route handlers do their own auth and must
  // never be redirected to an HTML sign-in page). A signed-in user hitting a
  // [school] slug they don't belong to is handled by the layout, which shows a
  // not-found view; nothing here looks a school up.
  const path = request.nextUrl.pathname;
  const isPublic =
    path === "/" ||
    path === "/privacy" ||
    path === "/terms" ||
    path === "/sign-in" ||
    path === "/sign-up" ||
    isUnderPath(path, "/auth") ||
    isUnderPath(path, "/api");
  const isProtected = !isPublic;
  const isAuthPage = path === "/sign-in" || path === "/sign-up";

  if (isProtected && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    // Preserve the full intended destination — including its query string — so
    // a deep link like /app/classes/x?tab=marks survives the sign-in round trip.
    url.search = "";
    // Say why, when it was us who signed them out a moment ago. A remembered
    // device whose 90 days ran out arrives already signed out (its cookies
    // expired by themselves) with only the old marker to show for it.
    const why = ended ?? (policy.known && policy.remembered && policy.expired ? "remember_ended" : null);
    if (why) url.searchParams.set("error", why);
    url.searchParams.set("next", path + request.nextUrl.search);
    return tidy(NextResponse.redirect(url));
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
