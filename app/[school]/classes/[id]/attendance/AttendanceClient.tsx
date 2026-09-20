"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import {
  markAttendance,
  markAllPresent,
  type AttendanceStatus,
} from "@/app/actions/attendance";
import {
  bulkButton,
  bulkResultMessage,
  fillUnmarkedPresent,
  type Row,
} from "./attendance-bulk";

const STATUSES: ReadonlyArray<{
  value: AttendanceStatus;
  label: string;
  short: string;
}> = [
  { value: "present", label: "Present", short: "P" },
  { value: "absent", label: "Absent", short: "AB" },
  { value: "approved_leave", label: "On approved leave", short: "L" },
  { value: "medical_leave", label: "Medical leave", short: "ML" },
];

export default function AttendanceClient({
  classId,
  day,
  rows: initialRows,
}: {
  classId: string;
  day: string;
  rows: Row[];
}) {
  const router = useRouter();
  const { school } = useParams<{ school: string }>();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState(initialRows);
  const [bulkPending, startBulkTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  function changeDate(nextDay: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("day", nextDay);
    router.push(`/${school}/classes/${classId}/attendance?${params.toString()}`);
  }

  function handleMarkAll() {
    setError(null);
    setBulkNote(null);
    startBulkTransition(async () => {
      const r = await markAllPresent(classId, day);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      // Say what happened: the button fills the unmarked only, and a press
      // that skips someone must not look like a press that did nothing.
      setBulkNote(bulkResultMessage(r.count, rows.length));
      // Mirror the server exactly: only the still-unmarked students become
      // present; anyone already absent / on leave keeps their status. See
      // fillUnmarkedPresent for why overwriting every row would lie.
      setRows((rs) => fillUnmarkedPresent(rs));
    });
  }

  // Pre-compute the day's totals so the teacher can see at a glance.
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    if (row.status) acc[row.status] = (acc[row.status] ?? 0) + 1;
    return acc;
  }, {});
  const marked = Object.values(counts).reduce((a, b) => a + b, 0);
  const bulk = bulkButton(rows);

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 justify-between border border-border rounded-md p-4 bg-surface">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="att-day" className="text-[13px] text-muted">
            Date
          </label>
          <input
            id="att-day"
            type="date"
            value={day}
            onChange={(e) => changeDate(e.target.value)}
            className="bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
        </div>

        <div className="flex flex-col gap-1.5 text-[13px] text-muted">
          <span>Marked today</span>
          <span className="text-text text-[15px] tabular-nums">
            {marked} of {rows.length}
            {marked === rows.length && rows.length > 0 ? " · all marked" : ""}
          </span>
        </div>

        <button
          type="button"
          onClick={handleMarkAll}
          disabled={bulkPending || bulk.disabled}
          className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded-md transition-colors duration-150 hover:border-muted/60 min-h-[40px] px-4 text-[14px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {bulkPending ? "Marking…" : bulk.label}
        </button>
      </div>

      {error ? (
        <p role="alert" aria-live="polite" className="mt-3 text-[14px] text-primary">
          {error}
        </p>
      ) : null}

      {bulkNote ? (
        <p role="status" aria-live="polite" className="mt-3 text-[14px] text-muted">
          {bulkNote}
        </p>
      ) : null}

      <ul className="mt-6 divide-y divide-border border border-border rounded-md overflow-hidden bg-bg">
        {rows.map((row, i) => (
          <AttendanceRow
            key={row.student.id}
            row={row}
            classId={classId}
            day={day}
            onLocalUpdate={(status) => {
              setBulkNote(null);
              setRows((rs) =>
                rs.map((r, idx) => (idx === i ? { ...r, status } : r)),
              );
            }}
          />
        ))}
      </ul>
    </div>
  );
}

function AttendanceRow({
  row,
  classId,
  day,
  onLocalUpdate,
}: {
  row: Row;
  classId: string;
  day: string;
  onLocalUpdate: (status: AttendanceStatus) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function setStatus(next: AttendanceStatus) {
    setError(null);
    // Optimistic UI: update locally immediately.
    onLocalUpdate(next);
    startTransition(async () => {
      const r = await markAttendance({
        classId,
        studentId: row.student.id,
        day,
        status: next,
      });
      if (!r.ok) {
        setError(r.error);
        // We don't revert the optimistic update — the user sees the error
        // inline and can retry. Rolling back here would feel jumpy.
      }
    });
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3 md:grid md:grid-cols-[80px_1fr_auto] md:gap-3 md:items-center">
      {/* Top row on mobile: roll · name + (optional) error.
          On md+, dissolves into the outer grid so roll and name take their own cells. */}
      <div className="flex items-baseline gap-3 min-w-0 md:contents">
        <span className="text-muted text-[14px] tabular-nums shrink-0">
          {row.student.roll_no || "—"}
        </span>
        <div className="min-w-0 flex-1 md:flex-initial">
          <p className="text-text text-[15px] truncate">{row.student.full_name}</p>
          {error ? (
            <p role="alert" className="text-[12px] text-primary mt-0.5">
              {error}
            </p>
          ) : null}
        </div>
      </div>

      {/* Status buttons — full row on mobile, grid cell on md+. */}
      <div
        className="flex gap-1 justify-end md:justify-start"
        role="radiogroup"
        aria-label={`Status for ${row.student.full_name}`}
      >
        {STATUSES.map((s) => {
          const active = row.status === s.value;
          return (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={pending}
              onClick={() => setStatus(s.value)}
              className={`min-w-[44px] h-[40px] px-2 text-[13px] rounded border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                active
                  ? "bg-primary text-white border-primary"
                  : "bg-bg text-muted border-border hover:border-muted/60"
              }`}
              title={s.label}
            >
              {s.short}
            </button>
          );
        })}
      </div>
    </li>
  );
}
