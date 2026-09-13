"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, useTransition } from "react";
import { archiveAssessment } from "@/app/actions/assessments";
import { formatDate } from "@/lib/dates";

type Assessment = {
  id: string;
  name: string;
  max_marks: number;
  conducted_on: string | null;
};

/**
 * One row in the assessments list (app/app/classes/[id]/marks/page.tsx).
 *
 * Two states:
 *   view              — title + meta in a Link (entire title block clickable
 *                       → marks entry page); Remove button to the right.
 *   confirm-remove    — full-row prompt with Cancel / Remove (primary).
 *
 * Why not a button-inside-link: nested interactive elements get messy
 * (the anchor swallows clicks, screen readers misannounce the role).
 * Splitting into a Link and a sibling button keeps the HTML clean and
 * the affordance obvious.
 */
export default function AssessmentRow({
  assessment,
  classId,
}: {
  assessment: Assessment;
  classId: string;
}) {
  const { school } = useParams<{ school: string }>();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function confirmRemove() {
    startTransition(async () => {
      setError(null);
      const result = await archiveAssessment(assessment.id);
      if (!result.ok) {
        setError(result.error);
        // Drop back to view so the user isn't stuck — they can retry.
        setConfirming(false);
        return;
      }
      // On success the row disappears via revalidatePath; no state to update.
    });
  }

  if (confirming) {
    return (
      <li className="bg-bg">
        <div className="flex flex-col gap-3 px-5 py-4 md:grid md:grid-cols-[1fr_auto] md:gap-3 md:items-center">
          <p className="text-text text-[15px]">
            Remove{" "}
            <strong className="font-semibold">{assessment.name}</strong>? Marks
            for it stay saved but it disappears from your assessments list.
          </p>
          <div className="flex items-center justify-end gap-2 shrink-0 md:justify-start">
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
        </div>
        {error ? (
          <p
            role="alert"
            aria-live="polite"
            className="px-5 pb-3 text-[14px] text-primary"
          >
            {error}
          </p>
        ) : null}
      </li>
    );
  }

  return (
    <li className="bg-bg">
      <div className="grid grid-cols-[1fr_auto] gap-3 items-center px-5 py-4">
        <Link
          href={`/${school}/classes/${classId}/marks/${assessment.id}`}
          className="block group transition-opacity"
        >
          <p className="font-heading font-semibold text-text text-[17px] md:text-[18px] group-hover:underline underline-offset-4 decoration-muted">
            {assessment.name}
          </p>
          <p className="mt-1 text-muted text-[13px]">
            Out of {assessment.max_marks}
            {assessment.conducted_on
              ? ` · ${formatDate(assessment.conducted_on)}`
              : ""}
          </p>
        </Link>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`Remove ${assessment.name}`}
          className="text-muted hover:text-primary underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-primary text-[13px] transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded px-2 py-1"
        >
          Remove
        </button>
      </div>
    </li>
  );
}
