// The Rahat team's sign-in with a password (lib/feature-flags.ts,
// TEAM_PASSWORD_SIGN_IN; the owner, 24 November 2026). Always open, like the
// team's code sign-in at /sign-in/team, whatever SIGN_IN_OPEN says. Rahat gives
// a password only to a team account (npm run team:password); everyone else's
// way in is the emailed code. Supabase still lets a signed-in person set a
// password on their own account (#1022): it opens only that same account.
import type { Metadata } from "next";
import Link from "next/link";
import PasswordForm from "@/components/auth/PasswordForm";
import { PASSWORD_SIGN_IN_COPY as COPY, teamSignInHref } from "@/components/auth/password-sign-in";
import { SIGN_IN_METADATA, type SignInParams } from "@/components/auth/sign-in-page";
import { robotCheckSiteKey, TEAM_SIGN_IN } from "@/lib/feature-flags";

export const metadata: Metadata = SIGN_IN_METADATA;

export default async function TeamPasswordSignInPage({
  searchParams,
}: {
  searchParams: Promise<SignInParams>;
}) {
  const params = await searchParams;
  // A repeated ?next arrives as an array: take the first.
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const codeHref = teamSignInHref(TEAM_SIGN_IN, next);
  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          Sign in to Rahat.
        </h1>
        <div className="mt-4">
          <PasswordForm next={next} robotCheckSiteKey={robotCheckSiteKey()} />
        </div>
        <p className="mt-8 text-muted text-[15px]">
          {COPY.forgotten}{" "}
          <Link
            href={codeHref}
            className="text-primary-hover underline underline-offset-4 hover:no-underline"
          >
            {COPY.codeInstead}
          </Link>
        </p>
      </div>
    </main>
  );
}
