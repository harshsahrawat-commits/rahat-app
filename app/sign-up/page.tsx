import type { Metadata } from "next";
import Link from "next/link";
import LaunchingSoon, { LAUNCHING_SOON_METADATA } from "@/components/auth/LaunchingSoon";
import { signInOpen } from "@/lib/feature-flags";

const SIGN_UP_METADATA: Metadata = {
  title: "Getting an account — Rahat",
  robots: { index: false, follow: false },
};

// Until launch this says "Launching soon", as /sign-in does, because its one
// link leads there (lib/feature-flags.ts, signInOpen).
export async function generateMetadata(): Promise<Metadata> {
  return signInOpen() ? SIGN_UP_METADATA : LAUNCHING_SOON_METADATA;
}

/**
 * The public sign-up door, closed. Rahat is invite-only: accounts are created
 * by the school or by Rahat, never self-made (founder ruling 2026-08-06). The
 * sign-in page no longer links here (issue #132); the route is kept so existing
 * links and bookmarks explain themselves instead of returning a 404, and it
 * stays noindex. It does not say which of the two makes a given account: today
 * the Rahat team makes them all; the admin adds staff from step 4 of the
 * rebuild, and schools add parents after step 5 (docs/school-architecture.md,
 * part 13).
 */
export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  // A repeated ?next param arrives as an array — take the first string. Carried
  // through to the sign-in link so a visitor who arrived here mid-journey still
  // lands where they were headed.
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const signInHref = next
    ? `/sign-in?next=${encodeURIComponent(next)}`
    : "/sign-in";

  return signInOpen() ? (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
          Rahat accounts are created for you.
        </h1>
        <p className="mt-4 text-muted text-[18px] leading-[1.55]">
          There is no public sign-up. Accounts are made by your school or by the
          Rahat team. When yours is ready, sign in with the email your school has
          for you and we'll send you a six-digit code.
        </p>

        <p className="mt-8 text-muted text-[15px]">
          Already have one?{" "}
          <Link
            href={signInHref}
            className="text-primary-hover underline underline-offset-4 hover:no-underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  ) : (
    <LaunchingSoon />
  );
}
