import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext, viaEntry } from "@/lib/redirects";

/**
 * Magic-link callback. Supabase redirects here with a `code` query param;
 * we exchange it for a session, then hand the remembered address to /app.
 *
 * The callback never goes to `next` itself. `safeNext()` stops an open
 * redirect (`?next=https://evil.com` would otherwise send a freshly
 * authenticated teacher off-origin with valid session cookies in tow), but it
 * cannot tell whether an in-app address exists or belongs to this person, and
 * an address that does not turned a successful sign-in into "Page not found".
 * /app knows the person's school and decides (see destinationFor).
 *
 * A link fails when it is opened in a different browser from the one that asked
 * for it (no PKCE verifier there) or a second time. The person is sent back to
 * sign in, and the address they were heading for goes with them, so the retry
 * still lands where they meant to go.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${viaEntry(rawNext)}`);
    }
  }

  const next = safeNext(rawNext, "");
  const retry = next && next !== "/app" ? `&next=${encodeURIComponent(next)}` : "";
  return NextResponse.redirect(`${origin}/sign-in?error=auth_failed${retry}`);
}
