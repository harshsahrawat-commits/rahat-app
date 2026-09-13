"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { updateStudent } from "@/app/actions/students";
import { istToday } from "@/lib/dates";

type Student = {
  id: string;
  full_name: string;
  roll_no: string | null;
  admission_no: string | null;
  date_of_birth: string | null;
  father_name: string | null;
  mother_name: string | null;
};

/**
 * Identity block at the top of the student profile page. Two states:
 *
 *   view  — name + class/roll/adm secondary line + DOB / parents grid + Edit button
 *   edit  — single inline form with all six fields, Save / Cancel
 *
 * Mirrors the inline-editing pattern from RosterRow and AddStudentRow.
 * No modal — keeps mobile working without focus-trap gymnastics. Inputs
 * use the same focus-visible outline + min-height conventions as the
 * roster row edit form.
 */
export default function StudentIdentityBlock({
  student,
  classId,
  isArchived = false,
}: {
  student: Student;
  classId: string;
  isArchived?: boolean;
}) {
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [fullName, setFullName] = useState(student.full_name);
  const [rollNo, setRollNo] = useState(student.roll_no ?? "");
  const [admissionNo, setAdmissionNo] = useState(student.admission_no ?? "");
  const [dob, setDob] = useState(student.date_of_birth ?? "");
  const [fatherName, setFatherName] = useState(student.father_name ?? "");
  const [motherName, setMotherName] = useState(student.mother_name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

  // requestAnimationFrame so the input has rendered before .focus() runs.
  useEffect(() => {
    if (mode !== "edit") return;
    const handle = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(handle);
  }, [mode]);

  function cancelEdit() {
    setFullName(student.full_name);
    setRollNo(student.roll_no ?? "");
    setAdmissionNo(student.admission_no ?? "");
    setDob(student.date_of_birth ?? "");
    setFatherName(student.father_name ?? "");
    setMotherName(student.mother_name ?? "");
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
        date_of_birth: dob || null,
        father_name: fatherName,
        mother_name: motherName,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMode("view");
    });
  }

  if (mode === "edit") {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            cancelEdit();
          }
        }}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label
              htmlFor="profile-full-name"
              className="block text-muted text-[13px] mb-1"
            >
              Name
            </label>
            <input
              id="profile-full-name"
              ref={nameRef}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isPending}
              className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </div>

          <div>
            <label
              htmlFor="profile-roll"
              className="block text-muted text-[13px] mb-1"
            >
              Roll
            </label>
            <input
              id="profile-roll"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              disabled={isPending}
              className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </div>

          <div>
            <label
              htmlFor="profile-adm"
              className="block text-muted text-[13px] mb-1"
            >
              Admission number
            </label>
            <input
              id="profile-adm"
              value={admissionNo}
              onChange={(e) => setAdmissionNo(e.target.value)}
              disabled={isPending}
              className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="profile-dob"
              className="block text-muted text-[13px] mb-1"
            >
              Date of birth
            </label>
            <input
              id="profile-dob"
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              disabled={isPending}
              className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </div>

          <div>
            <label
              htmlFor="profile-father"
              className="block text-muted text-[13px] mb-1"
            >
              Father&rsquo;s name
            </label>
            <input
              id="profile-father"
              value={fatherName}
              onChange={(e) => setFatherName(e.target.value)}
              disabled={isPending}
              className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </div>

          <div>
            <label
              htmlFor="profile-mother"
              className="block text-muted text-[13px] mb-1"
            >
              Mother&rsquo;s name
            </label>
            <input
              id="profile-mother"
              value={motherName}
              onChange={(e) => setMotherName(e.target.value)}
              disabled={isPending}
              className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            />
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center justify-center bg-primary text-white font-medium rounded transition-colors duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-4 text-[14px]"
          >
            {isPending ? "Saving…" : "Save changes"}
          </button>
          <button
            type="button"
            onClick={cancelEdit}
            disabled={isPending}
            className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded transition-colors duration-150 hover:border-muted/60 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-3 text-[14px]"
          >
            Cancel
          </button>
        </div>

        {error ? (
          <p
            role="alert"
            aria-live="polite"
            className="mt-3 text-[14px] text-primary"
          >
            {error}
          </p>
        ) : null}
      </form>
    );
  }

  // VIEW mode
  const dobInfo = formatDOB(student.date_of_birth);
  const secondaryParts: string[] = [];
  if (student.roll_no) secondaryParts.push(`Roll ${student.roll_no}`);
  if (student.admission_no) secondaryParts.push(`Adm ${student.admission_no}`);

  return (
    <div>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0 flex-1">
          <h1 className="font-heading font-semibold text-text text-[28px] md:text-[36px] leading-[1.15] tracking-tight">
            {student.full_name}
          </h1>
          {secondaryParts.length > 0 ? (
            <p className="mt-2 text-muted text-[15px] tabular-nums">
              {secondaryParts.join(" · ")}
            </p>
          ) : null}
        </div>
        {isArchived ? null : (
          <button
            type="button"
            onClick={() => setMode("edit")}
            className="inline-flex items-center justify-center bg-bg text-text border border-border font-medium rounded-md transition-colors duration-150 hover:border-muted/60 min-h-[40px] px-4 text-[14px]"
          >
            Edit details
          </button>
        )}
      </div>

      <dl className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
        <div>
          <dt className="text-muted text-[13px]">Date of birth</dt>
          <dd className="mt-1 text-text text-[15px]">
            {dobInfo ? (
              dobInfo.age !== null ? (
                <span>
                  {dobInfo.display}{" "}
                  <span className="text-muted">(age {dobInfo.age})</span>
                </span>
              ) : (
                dobInfo.display
              )
            ) : (
              <span className="text-muted">—</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted text-[13px]">Father</dt>
          <dd className="mt-1 text-text text-[15px]">
            {student.father_name || <span className="text-muted">—</span>}
          </dd>
        </div>
        <div>
          <dt className="text-muted text-[13px]">Mother</dt>
          <dd className="mt-1 text-text text-[15px]">
            {student.mother_name || <span className="text-muted">—</span>}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/**
 * Parse a YYYY-MM-DD birth date into an Indian-format display string and an
 * integer age in years. Returns null when the date is missing or malformed
 * so the caller can render a dash. Age is computed via year/month/day
 * comparison, which is timezone-stable enough for "this is the 12-year-old
 * in Class 8" use cases.
 */
function formatDOB(
  dob: string | null,
): { display: string; age: number | null } | null {
  if (!dob) return null;
  const parts = dob.split("-");
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return null;

  const display = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);

  // Compare against "today" in IST, not UTC: a UTC "now" reads a day behind
  // the teacher's actual date for ~5.5h after midnight IST, which could shave
  // a year off the age on a birthday boundary.
  const today = istToday();
  let age = today.year - year;
  if (
    today.month < month ||
    (today.month === month && today.day < day)
  ) {
    age -= 1;
  }

  return { display, age: age >= 0 ? age : null };
}
