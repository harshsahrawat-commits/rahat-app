"use client";

// Error boundary for the whole /app product subtree. When a Server Component
// read throws a genuine query failure (surfaced by lib/supabase/read-guard),
// this renders a calm "couldn't load" state with a retry — NOT the page's
// empty state. The third read state — failed (state.md gotcha #18). The app
// header (rendered by the layout above this boundary) stays in place.
import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] route error:", error);
  }, [error]);

  return (
    <section className="px-6 md:px-10 py-16 md:py-24">
      <div className="max-w-[560px] mx-auto text-center">
        <h1 className="font-heading font-semibold text-text text-[24px] md:text-[28px] leading-[1.2] tracking-tight">
          Couldn&rsquo;t load this.
        </h1>
        <p className="mt-3 text-muted text-[16px] leading-[1.55]">
          Something went wrong loading your data. Your work is safe. Try again
          in a moment.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-8 inline-flex items-center justify-center bg-primary text-white font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px]"
        >
          Try again
        </button>
      </div>
    </section>
  );
}
