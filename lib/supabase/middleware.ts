import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { viaEntry } from "@/lib/redirects";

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

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: getUser() (not getSession) — getUser revalidates the JWT
  // against the auth server, getSession just returns whatever's in the cookie.
  const {
    data: { user },
  } = await supabase.auth.getUser();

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
    url.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(url);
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

  return response;
}
