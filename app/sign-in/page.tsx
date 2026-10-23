import type { Metadata } from "next";
import LaunchingSoon, { LAUNCHING_SOON_METADATA } from "@/components/auth/LaunchingSoon";
import SignInScreen, { SIGN_IN_METADATA, type SignInParams } from "@/components/auth/SignInScreen";
import { signInOpen } from "@/lib/feature-flags";

// Until launch the public sees "Launching soon" here and the team signs in at
// /sign-in/team; on the local stack this is the sign-in page as before
// (lib/feature-flags.ts, signInOpen).
export async function generateMetadata(): Promise<Metadata> {
  return signInOpen() ? SIGN_IN_METADATA : LAUNCHING_SOON_METADATA;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<SignInParams>;
}) {
  const params = await searchParams;
  return signInOpen() ? <SignInScreen params={params} /> : <LaunchingSoon />;
}
