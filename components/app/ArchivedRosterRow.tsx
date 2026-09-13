"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, useTransition } from "react";
import { restoreStudent } from "@/app/actions/students";

type Student = {
  id: string;
  roll_no: string | null;
  admission_no: string | null;
  full_name: string;
};

/**
 * One row of the archived-students section shown when the roster toggle is
 * on. Mirrors RosterRow's grid so archived rows slot visually beneath the
 * active list. Only affordance is Restore — Edit/Remove are deliberately
 * absent (the profile page hides Edit while archived; re-removing makes no
 * sense). Linking to the profile still works because the archived profile
 * renders with the banner from PR #46.
 */
export default function ArchivedRosterRow({
  student,
  classId,
}: {
  student: Student;
  classId: string;
}) {
  const { school } = useParams<{ school: string }>();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleRestore() {
    startTransition(async () => {
      setError(null);
      const r = await restoreStudent(student.id);
      if (!r.ok) setError(r.error);
      // On success the row disappears on revalidate; no state to update.
    });
  }

  return (
    <li className="bg-surface/40">
      <div className="grid grid-cols-[80px_1fr_auto] gap-3 items-center px-4 py-3">
        <span className="text-muted/70 text-[14px] tabular-nums">
          {student.roll_no || "—"}
        </span>
        <Link
          href={`/${school}/classes/${classId}/students/${student.id}`}
          className="flex flex-col min-w-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded"
          aria-label={`Open ${student.full_name}'s archived profile`}
        >
          <span className="text-muted text-[16px] truncate hover:text-text hover:underline underline-offset-4 decoration-muted">
            {student.full_name}
          </span>
          {student.admission_no ? (
            <span className="text-muted/70 text-[12px] tabular-nums">
              Adm {student.admission_no}
            </span>
          ) : null}
        </Link>
        <button
          type="button"
          onClick={handleRestore}
          disabled={isPending}
          aria-label={`Restore ${student.full_name}`}
          className="text-primary hover:text-primary-hover underline underline-offset-4 decoration-1 decoration-primary/40 hover:decoration-primary text-[13px] transition-colors duration-150 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded px-1"
        >
          {isPending ? "Restoring…" : "Restore"}
        </button>
      </div>
      {error ? (
        <p
          role="alert"
          aria-live="polite"
          className="px-4 pb-3 text-[14px] text-primary"
        >
          {error}
        </p>
      ) : null}
    </li>
  );
}
