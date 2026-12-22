// The Rahat team's second step after its password (lib/feature-flags.ts,
// TEAM_CODE_SIGN_IN; #1003, Harsh, 21 December 2026): the six-digit code from
// an authenticator app on the member's phone, or, the first time, a QR code to
// scan once. It is shown only to a sign-in that began with a password and
// has not typed the code yet (teamCodeStepDue()): the password page sends a
// member here, and since migration 20261221233000 nobody else can sign in
// with a password. That is read from the sign-in's own claims, because
// is_rahat_team() answers no until the code is typed. A member of the team
// whose sign-in began with an emailed code is asked to sign out and sign in
// again with the password. Anyone else is sent on: signed out to the team's
// password page, signed in (a member who typed the code included) to their
// own home.
import type { Metadata } from "next";
import { signOut } from "@/app/actions/auth";
import { redirect } from "next/navigation";
import TeamCodeForm from "@/components/auth/TeamCodeForm";
import { TEAM_CODE_COPY as COPY } from "@/components/auth/team-code";
import { SIGN_IN_METADATA, type SignInParams } from "@/components/auth/sign-in-page";
import { teamSignInHref } from "@/components/auth/password-sign-in";
import { TEAM_PASSWORD_SIGN_IN } from "@/lib/feature-flags";
import { hasTypedTeamCode, onTeamList, teamCodeStepDue } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import { viaEntry } from "@/lib/redirects";

export const metadata: Metadata = SIGN_IN_METADATA;

export default async function TeamCodeSignInPage({
  searchParams,
}: {
  searchParams: Promise<SignInParams>;
}) {
  const params = await searchParams;
  // A repeated ?next arrives as an array: take the first.
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(teamSignInHref(TEAM_PASSWORD_SIGN_IN, next));
  // The form only for a sign-in that began with the password: Supabase takes
  // the authenticator code after the team's password alone (check_sign_in(),
  // migration 20261221233000).
  const byPassword = await teamCodeStepDue();
  // A member of the team whose sign-in has not typed the code by another way
  // in (an emailed code from before they joined the team) is sent here by the
  // team's frame; sending them on would send them straight back, and the form
  // would refuse every code. They are asked to sign in again with the password.
  // Asked of the team's list, because is_rahat_team() answers no until the
  // code is typed.
  const otherWayIn = !byPassword && (await onTeamList()) && !(await hasTypedTeamCode());
  if (!byPassword && !otherWayIn) redirect(viaEntry(next));
  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          Sign in to Rahat.
        </h1>
        {byPassword ? (
          <div className="mt-4">
            <TeamCodeForm next={next} />
          </div>
        ) : (
          <div className="mt-4">
            <p className="text-[17px] text-text">{COPY.passwordFirst}</p>
            <form action={signOut} className="mt-6">
              <button
                type="submit"
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text transition-colors duration-150 hover:border-muted"
              >
                {COPY.signOut}
              </button>
            </form>
          </div>
        )}
        <p className="mt-8 text-muted text-[15px]">{COPY.lostPhone}</p>
      </div>
    </main>
  );
}
