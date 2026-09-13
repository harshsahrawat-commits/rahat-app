"use client";

import { useTransition } from "react";
import { restoreStudent } from "@/app/actions/students";

/**
 * Read-only banner shown at the top of an archived student's profile page.
 * Restore is the only action a teacher can take in the archived state —
 * identity-block edit affordances are hidden until restore lands.
 */
export default function ArchivedStudentBanner({
  studentId,
}: {
  studentId: string;
}) {
  const [isPending, startTransition] = useTransition();

  function handleRestore() {
    startTransition(async () => {
      await restoreStudent(studentId);
    });
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-surface border border-border rounded px-4 py-3"
    >
      <p className="text-muted text-[14px]">
        This student is archived. Restore to make edits.
      </p>
      <button
        type="button"
        onClick={handleRestore}
        disabled={isPending}
        className="inline-flex items-center justify-center bg-primary text-white font-medium rounded transition-colors duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[36px] px-3 text-[14px] self-start sm:self-auto"
      >
        {isPending ? "Restoring…" : "Restore"}
      </button>
    </aside>
  );
}
