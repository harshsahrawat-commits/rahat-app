// What the public sees at /sign-in and /sign-up until launch (the owner, 24
// October 2026): one line and no form. The Rahat team signs in at its own
// address meanwhile (lib/feature-flags.ts, signInOpen and TEAM_SIGN_IN).
import type { Metadata } from "next";

export const LAUNCHING_SOON_METADATA: Metadata = {
  title: "Launching soon — Rahat",
  robots: { index: false, follow: false },
};

export default function LaunchingSoon() {
  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        Launching soon.
      </h1>
    </main>
  );
}
