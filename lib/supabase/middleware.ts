import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { safeNext } from "@/lib/redirects";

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
  // [school] slug they don't belong to is handled by the layout (404), not here.
  const path = request.nextUrl.pathname;
  const isPublic =
    path === "/" ||
    path === "/privacy" ||
    path === "/terms" ||
    path === "/sign-in" ||
    path === "/sign-up" ||
    path.startsWith("/auth") ||
    path.startsWith("/api");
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

  // A signed-in teacher has no use for the sign-in or sign-up page. Honor a
  // safe `next` if present (a deep link that landed here while already signed
  // in) instead of always dumping them on /app. safeNext blocks open redirects.
  if (isAuthPage && user) {
    const dest = safeNext(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(dest, request.url));
  }

  return response;
}
