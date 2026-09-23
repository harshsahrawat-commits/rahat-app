"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import type { FieldKey } from "@/lib/ingestion/fields";
import type { SourceRegion } from "@/lib/ingestion/source-region";
import { commitFromQueue, rejectFromQueue } from "@/app/actions/verification";
import { CHECK_AGAINST_SCAN, fieldLabel, reasonLine } from "./task-copy";
import { editableFields } from "./editable-fields";
import ScanCrop from "./ScanCrop";
import { NEXT_TASK, focusAfterResolve } from "./focus-after-resolve";

export type GroupTask = { id: string; reason: string; field: FieldKey | null };
export type GroupField = {
  value: string | null;
  grounded: boolean;
  region: SourceRegion | null;
};
export type GroupCandidate = {
  id: string;
  fullName: string;
  admissionNo: string | null;
  dateOfBirth: string | null;
};

/**
 * One queued document: its doubts, each beside the scan region it was read
 * from, and the clerk's decisions — fix a value, pick a division, attach to
 * the matched student, add as new, or reject the document. Inline states, no
 * modals (the product pattern).
 *
 * The admission number is editable whether or not it was doubted (see
 * `editableFields`), so a misread digit that collides with a classmate can be
 * corrected instead of dead-ending. What each committed value is attributed to
 * follows the locked ownership rule: the clerk confirms the school-assigned
 * values, and a personal detail they type is recorded as theirs to have entered
 * but waits for the parent's own confirmation (see `commitFromQueue`).
 */
export default function TaskGroup({
  documentId,
  docLabel,
  mime,
  storagePath,
  pageRotations,
  tasks,
  fields,
  candidates,
}: {
  documentId: string;
  docLabel: string;
  mime: string | null;
  storagePath: string;
  /** Each page's measured rotation, keyed by page number — every field's crop is
   * oriented by the page ITS OWN region sits on, so a multi-page form
   * photographed at mixed angles shows each region upright. A page absent from
   * the map (and every legacy payload, which carries none) rotates 0. */
  pageRotations: Record<number, 0 | 90 | 180 | 270>;
  tasks: GroupTask[];
  fields: Partial<Record<FieldKey, GroupField>>;
  candidates: GroupCandidate[];
}) {
  const router = useRouter();
  const [fixes, setFixes] = useState<Partial<Record<FieldKey, string>>>({});
  const [division, setDivision] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const inputFields = editableFields(tasks);
  const docLevel = tasks.filter((t) => t.field === null);

  async function run(label: string, action: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(label);
    setError(null);
    const result = await action();
    setBusy(null);
    // Reconcile with the server whatever the outcome: a commit that succeeded
    // but whose doubt-cleanup blipped (or hit the already-handled path) has
    // already revalidated server-side, so refresh either way — otherwise a real
    // save leaves the clerk staring at a red error above a stale card.
    router.refresh();
    if (!result.ok) {
      setError(result.error ?? "Couldn't save. Try again in a moment.");
      return false;
    }
    // This card leaves the list with the refresh; the focus goes to the next
    // one first, so the keyboard does not start again at the top.
    focusAfterResolve(rootRef.current, NEXT_TASK.group);
    return true;
  }

  async function addNew() {
    if (
      await run("add", () =>
        commitFromQueue({ documentId, mode: "new", division: division || null, fixes }),
      )
    ) {
      setDone("Added to the register.");
    }
  }

  async function attach(studentId: string) {
    if (
      await run(`attach-${studentId}`, () =>
        commitFromQueue({ documentId, mode: "attach", studentId, fixes }),
      )
    ) {
      setDone("Attached to the student's record.");
    }
  }

  async function reject() {
    if (await run("reject", () => rejectFromQueue({ documentId }))) {
      setDone("Rejected. The photo stays on file.");
    }
  }

  // In the page from the start, so a screen reader hears the answer arrive:
  // text that appears together with its live region is often not read out.
  const status = (
    <p role="status" className={done ? "text-[15px] text-text" : "sr-only"}>
      {done ?? ""}
    </p>
  );

  if (done) {
    return (
      <div ref={rootRef} className="border border-border rounded-md bg-bg px-5 py-4">
        {status}
      </div>
    );
  }

  const busyNow = busy !== null;

  return (
    <div ref={rootRef} className="border border-border rounded-md bg-bg px-5 py-5">
      {status}
      <div className="flex items-baseline justify-between gap-4">
        <h2
          data-task-heading
          tabIndex={-1}
          className="font-heading font-semibold text-text text-[19px] rounded-sm focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-4"
        >
          {docLabel}
        </h2>
        <span className="text-muted text-[13px]">
          {tasks.length === 1 ? "1 doubt" : `${tasks.length} doubts`}
        </span>
      </div>

      {/* Field-scoped doubts: the value beside the scan it was read from — plus
          the school-assigned fields, always editable (the escape hatch). */}
      {inputFields.length > 0 ? (
        <ul className="mt-4 space-y-5">
          {inputFields.map((field) => {
            const f = fields[field];
            const doubts = tasks.filter((t) => t.field === field);
            const inputId = `${documentId}-${field}`;
            return (
              <li key={field} className="grid gap-2 sm:grid-cols-[1fr_280px] sm:gap-4">
                <div>
                  <label htmlFor={inputId} className="block text-[14px] font-medium text-text">
                    {fieldLabel(field)}
                  </label>
                  {doubts.length > 0 ? (
                    doubts.map((t) => (
                      <p key={t.id} className="mt-1 text-muted text-[13px]">
                        {reasonLine(t.reason)}
                      </p>
                    ))
                  ) : (
                    <p className="mt-1 text-muted text-[13px]">{CHECK_AGAINST_SCAN}</p>
                  )}
                  <input
                    id={inputId}
                    type="text"
                    defaultValue={f?.value ?? ""}
                    onChange={(e) =>
                      setFixes((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    readOnly={busyNow}
                    className="mt-2 w-full min-h-[44px] rounded-md border border-muted/75 bg-bg px-3 text-[15px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 read-only:opacity-80"
                  />
                </div>
                <ScanCrop
                  storagePath={storagePath}
                  mime={mime}
                  region={f?.region ?? null}
                  rotate={pageRotations[f?.region?.page ?? 1] ?? 0}
                />
              </li>
            );
          })}
        </ul>
      ) : null}

      {/* Document-level doubts (contradictions, register alarms, authority). */}
      {docLevel.length > 0 ? (
        <ul className="mt-4 space-y-1">
          {docLevel.map((t) => (
            <li key={t.id} className="text-[14px] text-text">
              {reasonLine(t.reason)}
            </li>
          ))}
        </ul>
      ) : null}

      {/* Candidates a contradiction points at — attach resolves the doubt the
          other way, deliberately, with the clerk's name on it. */}
      {candidates.length > 0 ? (
        <div className="mt-5">
          <p className="text-[14px] font-medium text-text">Already on the register</p>
          <ul className="mt-2 divide-y divide-border border border-border rounded-md overflow-hidden">
            {candidates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="text-[14px] text-text">
                  {c.fullName}
                  <span className="text-muted">
                    {" · "}
                    {c.admissionNo ? `adm ${c.admissionNo}` : "no admission number"}
                    {c.dateOfBirth ? ` · born ${c.dateOfBirth}` : ""}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  busy={busyNow}
                  onClick={() => void attach(c.id)}
                  className="px-4 py-2 text-[14px]"
                >
                  {busy === `attach-${c.id}` ? "Attaching…" : "This is the same student"}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Division pick — required for a new student; the queue never guesses
          a placement (ADR 0009). The one place the hidden primary/secondary
          split still reaches the screen: step 5 replaces it with the Class
          the child joins (docs/school-architecture.md part 13, issue #84). */}
      <fieldset className="mt-5">
        <legend className="text-[14px] font-medium text-text">Division</legend>
        <div className="mt-2 flex gap-5">
          {["primary", "secondary"].map((d) => (
            <label key={d} className="flex items-center gap-2 text-[14px] text-text min-h-[40px]">
              <input
                type="radio"
                name={`${documentId}-division`}
                value={d}
                checked={division === d}
                onChange={() => setDivision(d)}
                className="h-4 w-4 accent-[var(--color-primary)]"
              />
              {d === "primary" ? "Primary" : "Secondary"}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="button" busy={busyNow} onClick={() => void addNew()} className="py-2">
          {busy === "add" ? "Adding…" : "Add as a new student"}
        </Button>
        <Button type="button" variant="secondary" busy={busyNow} onClick={() => void reject()} className="py-2">
          {busy === "reject" ? "Rejecting…" : "Reject document"}
        </Button>
      </div>

      {error ? (
        <p role="alert" aria-live="polite" className="mt-3 text-[14px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}
