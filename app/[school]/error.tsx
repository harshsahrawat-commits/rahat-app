"use client";

// Error boundary for the whole /app product subtree. When a Server Component
// read throws a genuine query failure (surfaced by lib/supabase/read-guard),
// this renders a calm "couldn't load" state with a retry — NOT the page's
// empty state. This is the third read state — failed. The app header
// (rendered by the layout above this boundary) stays in place.
//
// "Try again" re-reads from the server as well as resetting the boundary
// (issue #33): a reset alone redrew the same failed read, so the button did
// nothing. The heading takes the focus so a screen reader hears what happened.
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

export default function AppError({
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
    <section className="px-6 md:px-10 py-16 md:py-24">
      <div className="max-w-[560px] mx-auto text-center">
        <h1
          ref={heading}
          tabIndex={-1}
          className="font-heading font-semibold text-text text-[24px] md:text-[28px] leading-[1.2] tracking-tight focus:outline-none"
        >
          Couldn&rsquo;t load this.
        </h1>
        <p className="mt-3 text-muted text-[16px] leading-[1.55]">
          Something went wrong loading your data. Your work is safe. Try again
          in a moment.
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
      </div>
    </section>
  );
}
