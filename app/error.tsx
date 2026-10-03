"use client";

// The "couldn't reach Rahat" screen for everything above the school's own page
// frame (issue #33): the /app entry, which decides where a person belongs, and
// a failure in the school frame itself (app/[school]/layout.tsx), which the
// school's error screen cannot catch because a boundary never catches its own
// segment's layout. Before this, a failed membership read sent a teacher to
// the parent page or showed "Page not found" on her own school's address.
//
// "Try again" re-reads from the server as well as resetting the boundary:
// resetting alone would redraw the same failed read. The heading takes the
// focus so a screen reader hears what happened.
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    console.error("[app] route error:", error);
    heading.current?.focus();
  }, [error]);

  return (
    <main id="main" className={`${PAGE_GUTTER} py-16 md:py-24`}>
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-heading font-semibold text-text text-[26px] md:text-[30px] leading-[1.2] tracking-tight focus:outline-none"
      >
        Couldn't reach Rahat just now.
      </h1>
      <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>
        Your work is safe. This is usually a brief hiccup; try again in a moment.
      </p>
      <button
        type="button"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          startTransition(() => {
            router.refresh();
            reset();
          });
        }}
        className="mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px] cursor-pointer aria-disabled:opacity-70"
      >
        {pending ? "Trying again…" : "Try again"}
      </button>
    </main>
  );
}
