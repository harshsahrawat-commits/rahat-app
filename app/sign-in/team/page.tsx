// The team's own sign-in address (lib/feature-flags.ts, TEAM_SIGN_IN): the
// sign-in page as it always was, everywhere, while /sign-in tells the public
// "Launching soon" until launch. Under the form, a line leads the Rahat team to
// its password sign-in, /sign-in/team/password.
import type { Metadata } from "next";
import SignInScreen, { SIGN_IN_METADATA, type SignInParams } from "@/components/auth/SignInScreen";

export const metadata: Metadata = SIGN_IN_METADATA;

export default async function TeamSignInPage({
  searchParams,
}: {
  searchParams: Promise<SignInParams>;
}) {
  return <SignInScreen params={await searchParams} teamPassword />;
}
