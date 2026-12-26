"use client";

/**
 * Sends a person on to another address of Rahat, once, in the browser (#1674).
 *
 * A page of the school that has only one place to go (Marks for a teacher
 * with one group, Applications with the office's last filters, ...) used to
 * call Next.js's redirect(). Under the school's loading screen
 * (app/[school]/loading.tsx) that also writes a tag into the page which loads
 * the new address a second time about a second later, and that second load
 * wiped whatever the person had started typing there. Such a page returns
 * <MoveOn href="..." /> (MoveOn.tsx, which draws this) instead; lib/page-redirect-lint.ts fails `npm test` on
 * a new redirect() under a loading screen.
 *
 * The person sees the loading screen's own "One moment…" until the next page
 * arrives, and the move replaces this address in the history, as redirect()
 * did, so Back does not bring them here to be sent on again. If the move
 * has not happened after a few seconds (Next.js 15.5 can stall a move in the
 * browser, #252), a plain link offers the way on. It never loads anything by
 * itself: a load the person did not ask for is what wiped their typing.
 */

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PAGE_GUTTER } from "@/lib/page-frame";

/** How long the move may take before the link is offered. */
export const MOVE_ON_SLOW_MS = 4000;

export const MOVE_ON_WORDS = {
  waiting: "One moment…",
  slow: "Still waiting?",
  open: "Open",
} as const;

export default function MoveOnNow({ href }: { href: string }) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);
  // React runs an effect twice while developing; each answer still sends once.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (sent.current !== href) {
      sent.current = href;
      router.replace(href);
    }
    const timer = setTimeout(() => setSlow(true), MOVE_ON_SLOW_MS);
    return () => clearTimeout(timer);
  }, [href, router]);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`} aria-busy="true">
      <p role="status" className="text-muted text-[15px]">
        {slow ? (
          <>
            {MOVE_ON_WORDS.slow}{" "}
            <a
              href={href}
              onClick={(e) => {
                // A plain press replaces this address, as the move would have; a
                // press that asks for a new tab is left to the browser.
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                window.location.replace(href);
              }}
              className="text-text underline underline-offset-4 decoration-muted/40 hover:decoration-text">
              {MOVE_ON_WORDS.open}
            </a>
          </>
        ) : (
          MOVE_ON_WORDS.waiting
        )}
      </p>
      <div className="mt-8 space-y-3" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-12 rounded-md bg-surface border border-border animate-pulse" />
        ))}
      </div>
    </section>
  );
}
