"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { keepOnFile, retryReading } from "@/app/actions/verification";
import Button from "@/components/ui/Button";
import type { UnreadStage } from "@/lib/ingestion/unread";
import { NEXT_TASK, focusAfterResolve } from "./focus-after-resolve";
import { retryOutcomeLine } from "./task-copy";

/**
 * The office's buttons on a document Rahat couldn't read (issue #107).
 *
 * "Try again" restarts from the step that failed. A form that is now read and
 * checked leaves this list, so the focus moves to the next row first (issue
 * #121); one that is still unread, or still not a form, stays, and so does the
 * focus. "Keep it on file" is offered only for a document the reader judged
 * not to be a form: the office confirms it is not one, and it leaves the list.
 */
export default function RetryReading({
  documentId,
  stage,
}: {
  documentId: string;
  stage: UnreadStage;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"retry" | "keep" | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const rowRef = useRef<HTMLSpanElement>(null);

  async function run(which: "retry" | "keep") {
    if (busy) return;
    setBusy(which);
    setLine(null);
    try {
      const result =
        which === "retry" ? await retryReading({ documentId }) : await keepOnFile({ documentId });
      if (!result.ok) {
        setLine(result.error);
      } else {
        setLine(which === "keep" ? "Kept on file." : retryOutcomeLine(result.outcome));
        const stays = which === "retry" && result.outcome === "not-a-form";
        if (!stays) focusAfterResolve(rowRef.current, NEXT_TASK.unread);
      }
      router.refresh();
    } catch {
      // A dropped connection: the document is safe and the step can be run
      // again, so say so calmly and never leave a button stuck.
      setLine("Couldn't reach Rahat just now. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <span ref={rowRef} className="flex flex-wrap items-center justify-end gap-3">
      {/* In the page from the start, so a screen reader hears it arrive. */}
      <span role="status" className={line ? "text-muted text-[13px]" : "sr-only"}>
        {line ?? ""}
      </span>
      {stage === "not-a-form" ? (
        <Button
          type="button"
          variant="secondary"
          busy={busy !== null}
          onClick={() => void run("keep")}
          className="px-4 py-2 text-[14px]"
        >
          {busy === "keep" ? "Saving…" : "Keep it on file"}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        busy={busy !== null}
        data-task-unread
        onClick={() => void run("retry")}
        className="px-4 py-2 text-[14px]"
      >
        {busy === "retry" ? "Reading…" : "Try again"}
      </Button>
    </span>
  );
}
