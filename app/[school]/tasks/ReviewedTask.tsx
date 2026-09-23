"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { resolveReviewedTask } from "@/app/actions/verification";
import Button from "@/components/ui/Button";
import { NEXT_TASK, focusAfterResolve } from "./focus-after-resolve";

/**
 * Close one committed-document doubt: the clerk has checked the value on the
 * student's record against the scan and marks it reviewed (invariant 7b), under
 * their own name. One tap resolves this specific task and refreshes the list.
 *
 * While saving the button is busy, not disabled, so it keeps the keyboard's
 * focus; once reviewed, the row leaves the list, and the focus moves to the
 * next row's button first (issue #121).
 */
export default function ReviewedTask({ taskId }: { taskId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const rowRef = useRef<HTMLSpanElement>(null);

  async function run() {
    setBusy(true);
    setError(null);
    const result = await resolveReviewedTask({ taskId });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      // An "already handled" means the server view has moved on — reconcile so
      // the stale row clears rather than sitting under a red error.
      router.refresh();
      return;
    }
    focusAfterResolve(rowRef.current, NEXT_TASK.review);
    setDone(true);
    router.refresh();
  }

  return (
    <span ref={rowRef} className="flex items-center gap-3">
      {/* In the page from the start, so a screen reader hears it arrive. */}
      <span role="status" className={done ? "text-muted text-[13px]" : "sr-only"}>
        {done ? "Marked reviewed." : ""}
      </span>
      {error ? (
        <span role="alert" aria-live="polite" className="text-[13px] text-primary-hover">
          {error}
        </span>
      ) : null}
      {done ? null : (
        <Button
          type="button"
          variant="secondary"
          busy={busy}
          data-task-review
          onClick={() => void run()}
          className="px-4 py-2 text-[14px]"
        >
          {busy ? "Saving…" : "Mark reviewed"}
        </Button>
      )}
    </span>
  );
}
