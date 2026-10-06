import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext, viaEntry } from "@/lib/redirects";
import { signInFailure } from "@/lib/sign-in-failures";

/**
 * Emailed-link callback. Supabase redirects here with a `code` query param;
 * we exchange it for a session, then hand the remembered address to /app.
 *
 * Sign-in no longer comes through here: the email carries a six-digit code that
 * is typed into /sign-in (components/auth/AuthForm.tsx), and a parent's or a
 * staff member's sign-in is made ready to use with a welcome email that has no
 * link (issue #3). What can still arrive is a sign-in email sent while the
 * hosted template was still a link.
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
 * still lands where they meant to go. The reason goes with them too: Supabase
 * names it (`error_code` on this address when it refuses the link, the error's
 * code when the exchange fails), and /sign-in turns it into what to do next.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");

  let exchangeErrorCode: string | undefined;
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${viaEntry(rawNext)}`);
    }
    exchangeErrorCode = error.code;
  }

  const failure = signInFailure({
    errorCode: searchParams.get("error_code"),
    exchangeErrorCode,
  });
  const next = safeNext(rawNext, "");
  const retry = next && next !== "/app" ? `&next=${encodeURIComponent(next)}` : "";
  return NextResponse.redirect(`${origin}/sign-in?error=${failure}${retry}`);
}
