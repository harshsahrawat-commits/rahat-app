"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addStudent } from "@/app/actions/students";

export default function AddStudentRow({ classId }: { classId: string }) {
  const [rollNo, setRollNo] = useState("");
  const [admissionNo, setAdmissionNo] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingRefocus, setPendingRefocus] = useState(false);
  const rollRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // The inputs are disabled while the action is in flight, so calling .focus()
  // synchronously after success is a no-op (browsers can't focus a disabled
  // element). Defer until the transition flips back to non-pending and the
  // input is enabled again.
  //
  // We focus the *roll* input on success — most rosters are entered with
  // sequential roll numbers, so the teacher's mental flow is "next roll, tab,
  // next name, enter". On error (validation), focus stays on / returns to the
  // name input since that's the missing field.
  useEffect(() => {
    if (!isPending && pendingRefocus) {
      rollRef.current?.focus();
      setPendingRefocus(false);
    }
  }, [isPending, pendingRefocus]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!fullName.trim()) {
          setError("A name is required.");
          nameRef.current?.focus();
          return;
        }
        startTransition(async () => {
          setError(null);
          const result = await addStudent(classId, {
            full_name: fullName,
            roll_no: rollNo,
            admission_no: admissionNo,
          });
          if (!result.ok) {
            setError(result.error);
            return;
          }
          // Clear; the useEffect above re-focuses the roll input once the
          // transition has flipped isPending back to false.
          setRollNo("");
          setAdmissionNo("");
          setFullName("");
          setPendingRefocus(true);
        });
      }}
      className="bg-surface border border-border rounded-md p-4"
    >
      {/*
        Layout. Mobile (< md): three inputs stack vertically, button fills width below.
        md+: roll (80px) | adm (110px) | name (1fr) | button (auto). Mirrors the
        roster-row grid so add-and-edit feel like the same surface.
      */}
      <div className="flex flex-col gap-2 md:grid md:grid-cols-[80px_110px_1fr_auto] md:gap-3 md:items-end">
        <div className="flex flex-col gap-1">
          <label htmlFor="add-roll" className="text-[12px] text-muted">
            Roll
          </label>
          <input
            ref={rollRef}
            id="add-roll"
            value={rollNo}
            onChange={(e) => setRollNo(e.target.value)}
            placeholder="01"
            disabled={isPending}
            className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="add-adm" className="text-[12px] text-muted">
            Adm no <span className="text-muted/60">(optional)</span>
          </label>
          <input
            id="add-adm"
            value={admissionNo}
            onChange={(e) => setAdmissionNo(e.target.value)}
            placeholder="4521"
            disabled={isPending}
            className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] tabular-nums min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="add-name" className="text-[12px] text-muted">
            Student name
          </label>
          <input
            ref={nameRef}
            id="add-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Add a student"
            disabled={isPending}
            className="w-full bg-bg text-text border border-border rounded px-3 py-2 text-[15px] min-h-[40px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center justify-center bg-primary text-white font-medium rounded transition-colors duration-150 hover:bg-primary-hover disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer min-h-[40px] px-4 text-[14px]"
        >
          {isPending ? "Adding…" : "Add"}
        </button>
      </div>
      {error ? (
        <p role="alert" aria-live="polite" className="mt-2 text-[14px] text-primary">
          {error}
        </p>
      ) : null}
    </form>
  );
}
