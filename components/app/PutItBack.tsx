"use client";

/**
 * One change Rahat made inside a page, said in one plain line, with "Put
 * it back" beside it (habits, capability 4; docs/habits-plan.md, "Where a
 * person sees it, and how they undo it"): the class the chooser chose by the
 * day, and the order of work due the same day (lib/habits/guesses.ts).
 *
 * One tap ends the change (app/api/habits/put-back): the line goes at once,
 * the page is read again without the guess, and Rahat keeps it away for four
 * weeks. If the request fails, the line comes back with a message, since the
 * change is still in force.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { GUESS_COPY } from "@/lib/habits/guesses";

export default function PutItBack({
  change,
  line,
  label,
  onPutBack,
  className = "",
}: {
  /** The change's id. */
  change: string;
  /** What Rahat did, in one line. */
  line: string;
  /** The button's name for a screen reader, naming what goes back. */
  label: string;
  /** Called once the change has ended, before the page is read again. */
  onPutBack?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [failed, setFailed] = useState(false);

  async function putBack() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setGone(true);
    try {
      const res = await fetch("/api/habits/put-back", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: change }),
      });
      if (!res.ok) throw new Error(`put back failed: ${res.status}`);
      onPutBack?.();
      router.refresh();
    } catch {
      setGone(false);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (gone && !failed) return null;
  return (
    <div className={className}>
      <p className="flex flex-wrap items-center gap-x-3 text-muted text-[15px] leading-[1.55]">
        <span>{line}</span>
        <button
          type="button"
          onClick={() => void putBack()}
          disabled={busy}
          aria-label={label}
          className="min-h-[44px] text-primary text-[15px] font-medium underline decoration-primary/40 underline-offset-4 hover:decoration-primary rounded-md disabled:opacity-60 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {GUESS_COPY.putBack}
        </button>
      </p>
      {failed ? (
        <p role="alert" className="mt-1 text-error text-[15px]">
          {GUESS_COPY.failed}
        </p>
      ) : null}
    </div>
  );
}
