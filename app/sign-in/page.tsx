import type { Metadata } from "next";
import AuthForm from "@/components/auth/AuthForm";
import { phoneSignInEnabled, robotCheckSiteKey } from "@/lib/feature-flags";
import { signInFailureMessage } from "@/lib/sign-in-failures";

export const metadata: Metadata = {
  title: "Sign in — Rahat",
  robots: { index: false, follow: false },
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  const params = await searchParams;
  // Next.js delivers a repeated query param (?next=a&next=b) as an array — take
  // the first so AuthForm always receives a single string, not a malformed one.
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;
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
      </div>
    </main>
  );
}
