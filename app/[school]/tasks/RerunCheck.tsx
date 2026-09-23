"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { rerunCheck } from "@/app/actions/verification";
import Button from "@/components/ui/Button";
import { NEXT_TASK, focusAfterResolve } from "./focus-after-resolve";

/** One tap re-runs resolve → triage for a form whose background check died.
 * Clean forms file themselves; doubts appear above as tasks.
 *
 * While checking the button is busy, not disabled, so it keeps the keyboard's
 * focus. A form that files itself, matches, or becomes a task leaves this list
 * with the refresh, so the focus moves to the next row's button first; one that
 * is only saved stays, and so does the focus (issue #121). */
export default function RerunCheck({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const rowRef = useRef<HTMLSpanElement>(null);

  async function run() {
    setBusy(true);
    setLine(null);
    try {
      const result = await rerunCheck({ documentId });
      if (!result.ok) {
        setLine(result.error);
        return;
      }
      if (result.outcome === "committed") setLine("Added to the register.");
      else if (result.outcome === "attached") setLine("Matched to a student.");
      else if (result.outcome === "queued") setLine("Needs a look — it's in the list above.");
      else if (result.outcome === "saved") setLine("Saved. The check will finish shortly.");
      else setLine("Done.");
      if (result.outcome !== "saved") focusAfterResolve(rowRef.current, NEXT_TASK.rerun);
      router.refresh();
    } catch {
      // The action itself failed (a throw, a dropped connection). Say so calmly
      // — the form is safe and the check re-runs — and never leave the button
      // stuck on "Checking…", which is what an unhandled rejection would do.
      setLine("Couldn't finish the check. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span ref={rowRef} className="flex items-center gap-3">
      {/* In the page from the start, so a screen reader hears it arrive. */}
      <span role="status" className={line ? "text-muted text-[13px]" : "sr-only"}>
        {line ?? ""}
      </span>
      <Button
        type="button"
        variant="secondary"
        busy={busy}
        data-task-rerun
        onClick={() => void run()}
        className="px-4 py-2 text-[14px]"
      >
        {busy ? "Checking…" : "Run the check"}
      </Button>
    </span>
  );
}
