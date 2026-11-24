// The sign-in screen itself: its heading and the form. Shown at /sign-in once
// Rahat is open to everyone, and always at the team's own address, /sign-in/team
// (lib/feature-flags.ts, signInOpen and TEAM_SIGN_IN), where a line under the
// form leads the Rahat team to its password sign-in (TEAM_PASSWORD_SIGN_IN).
import Link from "next/link";
import AuthForm from "@/components/auth/AuthForm";
import { PASSWORD_SIGN_IN_COPY, teamSignInHref } from "@/components/auth/password-sign-in";
import { phoneSignInEnabled, robotCheckSiteKey, TEAM_PASSWORD_SIGN_IN } from "@/lib/feature-flags";
import { signInFailureMessage } from "@/lib/sign-in-failures";
import type { SignInParams } from "./sign-in-page";

export { SIGN_IN_METADATA, type SignInParams } from "./sign-in-page";

/**
 * `teamPassword`: add the line that leads a member of the Rahat team to their
 * password sign-in. Only the team's own address passes it; /sign-in is the
 * public's page, and nobody there has a password.
 */
export default function SignInScreen({ params, teamPassword = false }: { params: SignInParams; teamPassword?: boolean }) {
  // Next.js delivers a repeated query param (?next=a&next=b) as an array — take
  // the first so AuthForm always receives a single string, not a malformed one.
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;
  const passwordHref = teamSignInHref(TEAM_PASSWORD_SIGN_IN, next);
  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          Sign in to Rahat.
        </h1>
        <div className="mt-4">
          <AuthForm
            next={next}
            initialError={signInFailureMessage(error)}
            phoneSignIn={phoneSignInEnabled()}
            robotCheckSiteKey={robotCheckSiteKey()}
          />
        </div>
        {teamPassword ? (
          <p className="mt-8 text-muted text-[15px]">
            {PASSWORD_SIGN_IN_COPY.linkLead}{" "}
            <Link
              href={passwordHref}
              className="text-primary-hover underline underline-offset-4 hover:no-underline"
            >
              {PASSWORD_SIGN_IN_COPY.link}
            </Link>
          </p>
        ) : null}
      </div>
    </main>
  );
}
