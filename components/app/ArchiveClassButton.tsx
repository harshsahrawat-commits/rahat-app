"use client";

import { useState, useTransition } from "react";
import { useParams, useRouter } from "next/navigation";
import { archiveClass } from "@/app/actions/classes";

/**
 * Lives in the class header (app/app/classes/[id]/layout.tsx).
 *
 * Two states: view (subtle "Remove this class" text button) and confirm
 * (inline prompt with Cancel / Remove). On successful archive, the layout
 * itself starts returning notFound() because it filters archived classes
 * out — so we MUST navigate the user away to /app, otherwise they'd see
 * a broken 404 mid-action.
 *
 * Same vocabulary as RosterRow ("Remove") even though the action is a
 * soft archive. The UI promise is "disappears from your dashboard"; the
 * data still exists for V1.1 restore.
 */
export default function ArchiveClassButton({
  classId,
  className,
}: {
  classId: string;
  className: string;
}) {
  const router = useRouter();
  const { school } = useParams<{ school: string }>();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmRemove() {
    startTransition(async () => {
      setError(null);
      const result = await archiveClass(classId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // The layout 404s archived classes — must navigate away before the
      // revalidate re-renders this page as not-found.
      router.push(`/${school}`);
      router.refresh();
    });
  }

  if (confirming) {
    return (
      <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
        <p className="text-text text-[14px]">
          Remove <strong className="font-semibold">{className}</strong>? Its
          students, marks, and attendance stay saved, but the class disappears
          from your dashboard.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setConfirming(false);
            }}
            disabled={isPending}
            className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded transition-colors duration-150 hover:border-muted/60 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-3 text-[14px]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmRemove}
            disabled={isPending}
            className="inline-flex items-center justify-center bg-primary text-white font-medium rounded transition-colors duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-4 text-[14px]"
          >
            {isPending ? "Removing…" : "Remove"}
          </button>
        </div>
        {error ? (
          <p
            role="alert"
            aria-live="polite"
            className="text-[14px] text-primary basis-full"
          >
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      aria-label={`Remove ${className}`}
      className="mt-3 text-muted hover:text-primary underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-primary text-[13px] transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded inline-block"
    >
      Remove this class
    </button>
  );
}
