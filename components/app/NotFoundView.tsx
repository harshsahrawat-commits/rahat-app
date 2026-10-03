import Link from "next/link";
import { PAGE_GUTTER } from "@/lib/page-frame";

/**
 * The one "this page doesn't exist" message, shown wherever a signed-in person
 * meets a wrong address. It is a section, not a page: each caller supplies the
 * <main> and whatever header fits (the app header inside a school, a bare
 * wordmark outside one).
 *
 * The button goes to /app, which sends staff to their school and a parent to
 * /parent, so it is right for whoever is looking at it; a signed-out visitor is
 * taken to sign in first. `prefetch` is off because /app is a redirect that
 * costs a school lookup, and a link sitting in the viewport would prefetch it.
 */
export default function NotFoundView({
  actionLabel = "Back to your home page",
}: {
  actionLabel?: string;
}) {
  return (
    <section className="px-6 md:px-10 py-16 md:py-24">
      <div className="max-w-[560px] mx-auto text-center">
        <h1 className="font-heading font-semibold text-text text-[24px] md:text-[28px] leading-[1.2] tracking-tight">
          This page doesn&rsquo;t exist.
        </h1>
        <p className="mt-3 text-muted text-[16px] leading-[1.55]">
          The address may be mistyped, or the page may have been removed. Your
          work is safe.
        </p>
        <Link
          href="/app"
          prefetch={false}
          className="mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px]"
        >
          {actionLabel}
        </Link>
      </div>
    </section>
  );
}

/**
 * The header for a not-found page that has no school to hang the app header on:
 * the wordmark alone, styled like AppHeader's, leading to /app.
 */
export function NotFoundHeader() {
  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-border">
      <div className={`${PAGE_GUTTER} h-16 flex items-center`}>
        <Link
          href="/app"
          prefetch={false}
          aria-label="Rahat — home"
          className="font-wordmark font-semibold text-[22px] md:text-[24px] text-text leading-none tracking-tight"
        >
          Rahat
        </Link>
      </div>
    </header>
  );
}
