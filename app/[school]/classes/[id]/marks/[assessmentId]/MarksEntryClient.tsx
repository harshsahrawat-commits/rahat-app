"use client";

import { useState, useTransition } from "react";
import { upsertMark, clearMark, type MarkStatus } from "@/app/actions/marks";

type Row = {
  student: {
    id: string;
    roll_no: string | null;
    full_name: string;
    position: number;
  };
  mark: {
    student_id: string;
    obtained_marks: number | null;
    status: string;
  } | null;
};

type SaveState = "idle" | "saving" | "saved" | "error";

export default function MarksEntryClient({
  classId,
  assessmentId,
  maxMarks,
  rows,
}: {
  classId: string;
  assessmentId: string;
  maxMarks: number;
  rows: Row[];
}) {
  return (
    <div className="bg-bg border border-border rounded-md overflow-hidden">
      <div className="hidden md:grid grid-cols-[80px_1fr_140px_140px_120px] gap-3 px-4 py-2 bg-surface text-muted text-[12px] font-medium">
        <span>Roll</span>
        <span>Name</span>
        <span>Marks</span>
        <span>Status</span>
        <span></span>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <MarksRow
            key={row.student.id}
            row={row}
            classId={classId}
            assessmentId={assessmentId}
            maxMarks={maxMarks}
          />
        ))}
      </ul>
    </div>
  );
}

function MarksRow({
  row,
  classId,
  assessmentId,
  maxMarks,
}: {
  row: Row;
  classId: string;
  assessmentId: string;
  maxMarks: number;
}) {
  const initialMarks = row.mark?.obtained_marks ?? null;
  const initialStatus: MarkStatus =
    (row.mark?.status as MarkStatus | undefined) ?? "submitted";

  const [marks, setMarks] = useState<string>(
    initialMarks !== null ? String(initialMarks) : "",
  );
  const [status, setStatus] = useState<MarkStatus>(initialStatus);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Tracks whether this row has a saved mark on the server right now.
  // Sourced from `row.mark` (server-rendered prop) initially, then
  // mutated locally on every successful upsert / clear so the "Saved"
  // indicator + the clear path stay correct without waiting for a
  // server revalidate to refresh `row.mark`. Without this:
  //   - a freshly-saved row would show blank instead of "Saved" once
  //     the saveState timer flips back to idle (initial row.mark === null)
  //   - clearing a freshly-saved row would no-op (the clear branch was
  //     gated on row.mark being truthy)
  const [hasSavedMark, setHasSavedMark] = useState<boolean>(!!row.mark);

  function persist(nextMarks: string, nextStatus: MarkStatus) {
    setError(null);

    // Empty + submitted = "not entered yet". Delete any existing row.
    if (nextStatus === "submitted" && nextMarks.trim() === "") {
      if (hasSavedMark) {
        startTransition(async () => {
          setSaveState("saving");
          const r = await clearMark(assessmentId, row.student.id);
          if (!r.ok) {
            setSaveState("error");
            setError(r.error);
            return;
          }
          setHasSavedMark(false);
          setSaveState("saved");
          setTimeout(() => setSaveState("idle"), 1500);
        });
      }
      return;
    }

    // Validate the marks value if status is submitted.
    let obtained: number | null = null;
    if (nextStatus === "submitted") {
      const n = Number(nextMarks);
      if (!Number.isFinite(n)) {
        setError("Enter a number, or mark absent.");
        setSaveState("error");
        return;
      }
      if (n < 0) {
        setError("Marks can't be negative.");
        setSaveState("error");
        return;
      }
      if (n > maxMarks) {
        setError(`Marks can't exceed ${maxMarks}.`);
        setSaveState("error");
        return;
      }
      obtained = n;
    }

    startTransition(async () => {
      setSaveState("saving");
      const r = await upsertMark({
        assessmentId,
        studentId: row.student.id,
        classId,
        obtainedMarks: obtained,
        status: nextStatus,
      });
      if (!r.ok) {
        setSaveState("error");
        setError(r.error);
        return;
      }
      setHasSavedMark(true);
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1500);
    });
  }

  function onMarksBlur() {
    persist(marks, status);
  }
  function onMarksKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
      // Advance to the next row's marks input, skipping rows whose input is
      // disabled (student marked Absent) so Enter never strands focus on a
      // field that can't be typed into.
      let sibling = e.currentTarget.closest("li")
        ?.nextElementSibling as HTMLElement | null;
      while (sibling) {
        const candidate = sibling.querySelector<HTMLInputElement>(
          'input[data-marks-input="true"]',
        );
        if (candidate && !candidate.disabled) {
          candidate.focus();
          candidate.select();
          break;
        }
        sibling = sibling.nextElementSibling as HTMLElement | null;
      }
    }
  }

  function onAbsentToggle(checked: boolean) {
    const next: MarkStatus = checked ? "absent" : "submitted";
    setStatus(next);
    if (next === "absent") setMarks("");
    persist(checked ? "" : marks, next);
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3 md:grid md:grid-cols-[80px_1fr_140px_140px_120px] md:gap-3 md:items-center">
      {/* Top row on mobile: roll · name. Both dissolve into the grid at md+. */}
      <div className="flex items-baseline gap-3 min-w-0 md:contents">
        <span className="text-muted text-[14px] tabular-nums shrink-0">
          {row.student.roll_no || "—"}
        </span>
        <span className="text-text text-[15px] truncate min-w-0 flex-1 md:flex-initial">
          {row.student.full_name}
        </span>
      </div>

      {/* Controls row on mobile: input · absent · save state. md+ grid cells. */}
      <div className="flex items-center gap-3 md:contents">
        <input
          type="number"
          inputMode="decimal"
          step="0.5"
          min={0}
          max={maxMarks}
          value={marks}
          disabled={status === "absent"}
          data-marks-input="true"
          aria-label={`Marks for ${row.student.full_name}`}
          onChange={(e) => {
            setMarks(e.target.value);
            if (saveState === "error") setSaveState("idle");
            if (error) setError(null);
          }}
          onBlur={onMarksBlur}
          onKeyDown={onMarksKeyDown}
          className={`flex-1 min-w-0 md:flex-initial md:w-full bg-bg text-text border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${saveState === "error" ? "border-primary" : "border-border"}`}
        />
        <label className="inline-flex items-center gap-2 text-[14px] text-text cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={status === "absent"}
            onChange={(e) => onAbsentToggle(e.target.checked)}
            className="accent-primary w-4 h-4"
          />
          Absent
        </label>
        <span
          aria-live="polite"
          className={`text-[12px] tabular-nums shrink-0 md:text-right ${
            saveState === "error"
              ? "text-primary"
              : saveState === "saved"
                ? "text-muted"
                : "text-muted/70"
          }`}
        >
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && "Saved"}
          {saveState === "error" && error}
          {saveState === "idle" && hasSavedMark && "Saved"}
        </span>
      </div>
    </li>
  );
}
