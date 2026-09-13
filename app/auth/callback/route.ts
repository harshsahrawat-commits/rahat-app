import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/redirects";

/**
 * Magic-link callback. Supabase redirects here with a `code` query param;
 * we exchange it for a session, then redirect to the protected destination
 * (or `/app` by default).
 *
 * The `next` param is sanitized via `safeNext()` to prevent open redirects:
 * `?next=https://evil.com` would otherwise send a freshly-authenticated
 * teacher off-origin with valid session cookies in tow.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/sign-in?error=auth_failed`);
}
