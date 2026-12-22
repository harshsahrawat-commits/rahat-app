import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { createClient } from "./server";

/**
 * The session resolver every parent API route shares.
 *
 * Rahat's parent surface is API-first (founder ruling, 2026-08-05): the same
 * route handlers serve the web app, Android and iOS. Those clients do not carry
 * a session the same way — the web app sends the Supabase cookie pair that
 * `@supabase/ssr` writes, and a native app holds a token it sends as
 * `Authorization: Bearer <jwt>`. A route that only understood one of them would
 * force the other surface onto a private side door, which is exactly the shape
 * the API-first ruling exists to prevent. So the two are resolved here, once,
 * and every parent endpoint calls this instead of building its own client.
 *
 * Two invariants this file exists to hold:
 *
 *  1. **The token is verified, never trusted.** Both branches end in
 *     `auth.getUser()`, which asks the auth server who this is. A JWT's claims
 *     are attacker-controlled until GoTrue has checked the signature, so nothing
 *     here reads `sub` out of the token itself.
 *
 *  2. **The returned client is an RLS client, never the admin one.** The bearer
 *     branch attaches the caller's own JWT to every PostgREST request, so the
 *     policies see that user and scope the rows. The security boundary stays in
 *     the database; the endpoint never re-implements it.
 *
 * The bearer branch reads no cookies at all — it passes an empty cookie adapter
 * — so a stale browser cookie can never win over (or blend with) an explicit
 * token. One request, one identity.
 *
 * The COOKIE branch is not built here: it is `lib/supabase/server.ts`'s
 * `createClient()`, the same client every server component and server action
 * uses. A second copy of that wiring would be free to drift from the original —
 * a changed cookie option or auth flag landing on one path and not the other —
 * and only the bearer branch ever needed to avoid `cookies()`.
 */

type RlsClient = Awaited<ReturnType<typeof createClient>>;

export type ApiSession = {
  /** RLS-scoped client bound to this caller. Never the service-role client. */
  supabase: RlsClient;
  user: User;
  /** How the caller proved who they are — useful for logs and rate-limit keys. */
  via: "cookie" | "bearer";
  /** The bearer token itself, for a check of its claims (getClaims(token)): a
   * client made for a token holds no stored sign-in to read them from. */
  token?: string;
};

/** Pull a bearer token out of an Authorization header, or null. */
export function bearerToken(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

/**
 * Resolve the signed-in user for an API request, accepting either a cookie
 * session or a bearer token. Returns null when the caller is not signed in —
 * the route turns that into a calm 401, so this never throws for a missing or
 * expired session.
 */
export async function resolveApiSession(req: Request): Promise<ApiSession | null> {
  const token = bearerToken(req.headers.get("authorization"));

  const supabase = token
    ? createServerClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
          // No cookies on this path: the token is the whole identity.
          cookies: { getAll: () => [], setAll: () => {} },
          global: { headers: { Authorization: `Bearer ${token}` } },
        },
      )
    : await createClient();

  const { data, error } = token
    ? await supabase.auth.getUser(token)
    : await supabase.auth.getUser();

  if (error || !data.user) return null;

  return token ? { supabase, user: data.user, via: "bearer", token } : { supabase, user: data.user, via: "cookie" };
}
