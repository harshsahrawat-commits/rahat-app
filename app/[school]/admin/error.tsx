"use client";

// A failed read inside School set-up (lib/supabase/read-guard throws). Without
// this file the error climbs to the school's error screen, above the set-up
// area's layout, and the menu disappears. The heading takes the focus so a
// screen reader hears what happened. "Try again" refreshes the server's data
// as well as the boundary: resetting alone would redraw the same failed read.
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PROSE } from "@/lib/page-frame";
import { ADMIN_COPY } from "./copy";

export default function AdminError({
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
    console.error("[admin] route error:", error);
    heading.current?.focus();
  }, [error]);

  return (
    <div>
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-heading font-semibold text-text text-[26px] sm:text-[30px] leading-[1.2] tracking-tight focus:outline-none"
      >
        {ADMIN_COPY.error.title}
      </h1>
      <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{ADMIN_COPY.error.body}</p>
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
        className="mt-8 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-6 py-3 text-[16px] aria-disabled:opacity-70"
      >
        {ADMIN_COPY.error.retry}
      </button>
    </div>
  );
}
