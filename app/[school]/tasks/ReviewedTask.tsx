"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { resolveReviewedTask } from "@/app/actions/verification";

/**
 * Close one committed-document doubt: the clerk has checked the value on the
 * student's record against the scan and marks it reviewed (invariant 7b), under
 * their own name. One tap resolves this specific task and refreshes the list.
 */
export default function ReviewedTask({ taskId }: { taskId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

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
    setDone(true);
    router.refresh();
  }

  if (done) {
    return <span className="text-muted text-[13px]">Marked reviewed.</span>;
  }

  return (
    <span className="flex items-center gap-3">
      {error ? (
        <span role="alert" aria-live="polite" className="text-[13px] text-primary">
          {error}
        </span>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="min-h-[40px] rounded-md border border-border bg-surface px-4 text-[14px] font-medium text-text hover:bg-bg disabled:opacity-60"
      >
        {busy ? "Saving…" : "Mark reviewed"}
      </button>
    </span>
  );
}
