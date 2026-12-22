// The Rahat team's second step after its password (lib/feature-flags.ts,
// TEAM_CODE_SIGN_IN; #1003, Harsh, 21 December 2026): the six-digit code from
// an authenticator app on the member's phone, or, the first time, a QR code to
// scan once. It is shown only to a sign-in that began with a password and
// has not typed the code yet (teamCodeStepDue()): the password page sends a
// member here, and since migration 20261221233000 nobody else can sign in
// with a password. That is read from the sign-in's own claims, because
// is_rahat_team() answers no until the code is typed. Anyone else is sent on: signed out to the team's
// password page, signed in (a member who typed the code included) to their
// own home.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import TeamCodeForm from "@/components/auth/TeamCodeForm";
import { TEAM_CODE_COPY as COPY } from "@/components/auth/team-code";
import { SIGN_IN_METADATA, type SignInParams } from "@/components/auth/sign-in-page";
import { teamSignInHref } from "@/components/auth/password-sign-in";
import { TEAM_PASSWORD_SIGN_IN } from "@/lib/feature-flags";
import { hasTypedTeamCode, isRahatTeam, teamCodeStepDue } from "@/lib/supabase/access";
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
  // Also a member of the team whose sign-in has not typed the code by another
  // way in (an emailed code before they joined the team): the team's frame
  // sends them here, and sending them on would send them straight back.
  const owesCode = (await teamCodeStepDue()) || ((await isRahatTeam()) && !(await hasTypedTeamCode()));
  if (!owesCode) redirect(viaEntry(next));
  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          Sign in to Rahat.
        </h1>
        <div className="mt-4">
          <TeamCodeForm next={next} />
        </div>
        <p className="mt-8 text-muted text-[15px]">{COPY.lostPhone}</p>
      </div>
    </main>
  );
}
