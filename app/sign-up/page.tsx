import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Getting an account — Rahat",
  robots: { index: false, follow: false },
};

/**
 * The public sign-up door, closed. Rahat is invite-only: accounts are created
 * by the school or by Rahat, never self-made (founder ruling 2026-08-06). The
 * route is kept so existing links and bookmarks explain themselves instead of
 * returning a 404, and it stays noindex.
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

  return (
    <main className="min-h-[100dvh] flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-[420px]">
        <h1 className="font-heading font-semibold text-text text-[36px] leading-[1.15] tracking-tight">
          Rahat accounts are created for you.
        </h1>
        <p className="mt-4 text-muted text-[17px] leading-[1.55]">
          There is no public sign-up. Your school sets up accounts for its
          parents, and the Rahat team sets up the school&rsquo;s own. When yours is
          ready, sign in with the email your school has for you and we&rsquo;ll
          send you a six-digit code.
        </p>

        <p className="mt-8 text-muted text-[15px]">
          Already have one?{" "}
          <Link
            href={signInHref}
            className="text-primary underline underline-offset-4 hover:no-underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
