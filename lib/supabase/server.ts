import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import type { Database } from "./database.types";
import { MARKER_COOKIE, applySessionPolicy } from "./session-cookies";

/**
 * Supabase client for use in Server Components, Server Actions, and Route
 * Handlers. Reads + writes the session cookie via `next/headers`.
 *
 * IMPORTANT: Always create a fresh client per request — never cache across
 * requests, because each user's session lives in their own cookies.
 */
export async function createClient() {
  const cookieStore = await cookies();
  // Behind Vercel the first hop's protocol arrives in this header; locally it is absent.
  const forwardedProto = (await headers()).get("x-forwarded-proto");
  const secure = forwardedProto?.split(",")[0].trim() === "https";

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            // How long this device may keep a session is decided in one place
            // (session-cookies.ts), not by the library's 400-day default. There
            // is no tick box here: a sign-in through an emailed link (the auth
            // callback) starts un-remembered, and a refresh keeps what it had.
            applySessionPolicy(cookiesToSet, {
              marker: cookieStore.get(MARKER_COOKIE)?.value,
              now: Math.floor(Date.now() / 1000),
              secure,
            }).forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Calling `set` from a Server Component is a no-op; the middleware
            // is responsible for refreshing cookies. Swallow silently.
          }
        },
      },
    },
  );
}
