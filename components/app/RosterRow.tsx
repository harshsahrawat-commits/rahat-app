"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { archiveStudent, updateStudent } from "@/app/actions/students";


type Mode = "view" | "edit" | "confirm-remove";

type Student = {
  id: string;
  roll_no: string | null;
  admission_no: string | null;
  full_name: string;
  /** null until a person verifies the record (ADR 0012 invariant 7a) — the
   * row shows the quiet unconfirmed mark while it is. */
  verified_at?: string | null;
};

/**
 * One row of the class roster. Three states:
 *
 *   view             — default, shows roll + name (+ adm no when present) + Edit/Remove
 *   edit             — inline form (roll + adm + name + Save/Cancel)
 *   confirm-remove   — confirmation prompt with Cancel/Remove (primary)
 *
 * No modal. Mirrors the inline-editing pattern already used by
 * AddStudentRow and MarksEntryClient — keeps the page chrome-free
 * and works on mobile without focus-trap gymnastics.
 *
 * Admission number is optional. When null, the secondary line under the
 * name is omitted entirely (no empty placeholder, no stray separator).
 * Father / mother / date_of_birth are accepted by `updateStudent` but
 * still have no UI surface — separate follow-up if anyone asks for them.
 */
export default function RosterRow({
  student,
  classId,
}: {
  student: Student;
  classId: string;
}) {
  const { school } = useParams<{ school: string }>();
  const [mode, setMode] = useState<Mode>("view");
  const [rollNo, setRollNo] = useState(student.roll_no ?? "");
  const [admissionNo, setAdmissionNo] = useState(student.admission_no ?? "");
  const [fullName, setFullName] = useState(student.full_name);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

  // Focus the name input when entering edit mode — typos in names are the
  // most common reason a teacher hits Edit. requestAnimationFrame so the
  // input has actually rendered before .focus() runs.
  useEffect(() => {
    if (mode !== "edit") return;
    const handle = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(handle);
  }, [mode]);

  function cancelEdit() {
    setRollNo(student.roll_no ?? "");
    setAdmissionNo(student.admission_no ?? "");
    setFullName(student.full_name);
    setError(null);
    setMode("view");
  }

  function save() {
    const trimmed = fullName.trim();
    if (!trimmed) {
      setError("A name is required.");
      nameRef.current?.focus();
      return;
    }
    startTransition(async () => {
      setError(null);
      const result = await updateStudent(student.id, classId, {
        full_name: trimmed,
        roll_no: rollNo,
        admission_no: admissionNo,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMode("view");
    });
  }

  function confirmRemove() {
    startTransition(async () => {
      setError(null);
      const result = await archiveStudent(student.id);
      if (!result.ok) {
        // Stay in confirm-remove mode: the view row has no error slot, so
        // switching back to "view" set the error and then immediately hid it.
        // Here the error renders under the Cancel/Remove buttons and the
        // teacher can retry or cancel.
        setError(result.error);
        return;
      }
      // On success the row disappears on revalidate; no state to update.
    });
  }

  // ---- EDIT
  if (mode === "edit") {
    return (
      <li className="bg-bg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          // Mobile (< md): inputs stack vertically (each input is a direct
          // flex-col child); md+: they dissolve into the four-column grid
          // [80px_110px_1fr_auto], matching AddStudentRow.
          className="flex flex-col gap-2 px-4 py-3 md:grid md:grid-cols-[80px_110px_1fr_auto] md:gap-3 md:items-center"
        >
          <input
            value={rollNo}
            onChange={(e) => setRollNo(e.target.value)}
            placeholder="Roll"
            disabled={isPending}
            aria-label={`Roll for ${student.full_name}`}
            className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <input
            value={admissionNo}
            onChange={(e) => setAdmissionNo(e.target.value)}
            placeholder="Adm no"
            disabled={isPending}
            aria-label={`Admission number for ${student.full_name}`}
            className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <input
            ref={nameRef}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Student name"
            disabled={isPending}
            aria-label="Student name"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancelEdit();
              }
            }}
            className="w-full min-w-0 bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <div className="flex items-center justify-end gap-2 md:justify-start">
            <button
              type="button"
              onClick={cancelEdit}
              disabled={isPending}
              className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded transition-colors duration-150 hover:border-muted/60 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-3 text-[14px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center justify-center bg-primary text-white font-medium rounded transition-colors duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-4 text-[14px]"
            >
              {isPending ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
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

  // ---- CONFIRM-REMOVE
  if (mode === "confirm-remove") {
    return (
      <li className="bg-bg">
        <div className="flex flex-col gap-2 px-4 py-3 md:grid md:grid-cols-[80px_1fr_auto] md:gap-3 md:items-center">
          {/* Roll + prompt on mobile share a row; md+ each is its own grid cell. */}
          <div className="flex items-baseline gap-3 md:contents">
            <span className="text-muted text-[14px] tabular-nums shrink-0">
              {student.roll_no || "—"}
            </span>
            <span className="text-text text-[15px] flex-1 md:flex-initial">
              Remove{" "}
              <strong className="font-semibold">{student.full_name}</strong>{" "}
              from the roster?
            </span>
          </div>
          <div className="flex items-center justify-end gap-2 md:justify-start">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("view");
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
            className="px-4 pb-3 text-[14px] text-primary"
          >
            {error}
          </p>
        ) : null}
      </li>
    );
  }

  // ---- VIEW (default)
  return (
    <li className="grid grid-cols-[80px_1fr_auto] gap-3 items-center px-4 py-3 bg-bg">
      <span className="text-muted text-[14px] tabular-nums">
        {student.roll_no || "—"}
      </span>
      <Link
        href={`/${school}/classes/${classId}/students/${student.id}`}
        className="flex flex-col min-w-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded"
        aria-label={`Open ${student.full_name}'s profile`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-text text-[16px] truncate hover:underline underline-offset-4 decoration-muted">
            {student.full_name}
          </span>
          {/* The record's "unconfirmed" tag is hidden until a parent's
              confirmation can clear it (issue #106; it returns with #112). */}
        </span>
        {student.admission_no ? (
          <span className="text-muted text-[12px] tabular-nums">
            Adm {student.admission_no}
          </span>
        ) : null}
      </Link>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setMode("edit")}
          aria-label={`Edit ${student.full_name}`}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted text-[13px] transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded px-1"
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => setMode("confirm-remove")}
          aria-label={`Remove ${student.full_name}`}
          className="text-muted hover:text-primary underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-primary text-[13px] transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded px-1"
        >
          Remove
        </button>
      </div>
    </li>
  );
}
