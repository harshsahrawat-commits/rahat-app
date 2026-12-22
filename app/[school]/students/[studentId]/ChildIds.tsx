"use client";

/**
 * A child's APAAR ID and PEN on the child's record, beside the admission
 * number (the families-own-details plan, P6, check 8). The admin and whoever
 * admits children (the office) read them, as child_ids() answers; teachers
 * do not (the coordinator's reading, 21 December 2026). Whoever admits
 * children, the admin included (#1025), types each with "Add" and corrects
 * one with "Change": the database keeps the old number in the record, closed,
 * and refuses a number another child holds (set_child_id(), migration
 * 20261222170000). The cover page of the child's transfer package prints what
 * stands here. The family reads both on their own page and changes neither.
 *
 * Each item is a <div> of the page's details list (<dl>), so the two numbers
 * sit in the same grid as the admission number. The action revalidates the
 * page, so it redraws with the number (useSetupAction).
 */

import { useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { saveChildId } from "@/app/actions/child-ids";
import { CHILD_ID_KINDS, CHILD_ID_WORDS as W, type ChildIdKind } from "@/lib/admissions/child-ids";

export default function ChildIds({
  school,
  studentId,
  first,
  ids,
  canChange,
}: {
  school: string;
  studentId: string;
  /** The child's first name, for "That is already Aarav's PEN." */
  first: string;
  ids: Record<ChildIdKind, string | null>;
  /** Whoever admits children: "Add" and "Change". */
  canChange: boolean;
}) {
  return (
    <>
      {CHILD_ID_KINDS.map((kind) => (
        <ChildId key={kind} school={school} studentId={studentId} first={first} kind={kind} value={ids[kind]} canChange={canChange} />
      ))}
    </>
  );
}

function ChildId({
  school,
  studentId,
  first,
  kind,
  value,
  canChange,
}: {
  school: string;
  studentId: string;
  first: string;
  kind: ChildIdKind;
  value: string | null;
  canChange: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { pending, error, done, run, setError } = useSetupAction();
  const label = W.label[kind];
  const fieldId = `child-id-${kind}`;

  const save = () =>
    run(() => saveChildId(school, { studentId, kind, value: typed }), {
      doneMessage: (r) => W.done(r.outcome, kind, first),
      onDone: () => setOpen(false),
    });

  return (
    <div>
      <dt className="text-muted text-[15px]">{label}</dt>
      {open ? (
        <dd className="mt-1">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <TextField
              id={fieldId}
              label={<span className="sr-only">{label}</span>}
              hint={value ? `${W.hint[kind]}. ${W.correctionNote}` : W.hint[kind]}
              error={error}
              inputMode="numeric"
              autoComplete="off"
              value={typed}
              readOnly={pending}
              width={WIDTH.name}
              className="tabular-nums"
              onChange={(e) => setTyped(e.target.value)}
            />
            <div className="flex items-center gap-3">
              <PrimaryButton type="submit" busy={pending}>
                {W.save}
              </PrimaryButton>
              <TextButton
                type="button"
                busy={pending}
                onClick={() => {
                  setOpen(false);
                  setError(null);
                }}
              >
                {W.cancel}
              </TextButton>
            </div>
          </form>
        </dd>
      ) : (
        <>
          <dd className="mt-0.5 text-text text-[18px] tabular-nums">{value ?? "—"}</dd>
          {canChange ? (
            <dd>
              <TextButton
                type="button"
                aria-label={`${value ? W.change : W.add} ${label}`}
                onClick={() => {
                  setTyped(value ?? "");
                  setError(null);
                  setOpen(true);
                }}
              >
                {value ? W.change : W.add}
              </TextButton>
            </dd>
          ) : null}
          <dd>
            <FormMessage done={done} />
          </dd>
        </>
      )}
    </div>
  );
}
