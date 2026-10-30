"use client";

/**
 * A test's mark sheet and its release buttons, together, because Publish waits
 * on the sheet: it opens once every child has a mark or Absent.
 *
 * THE SHEET. One row per child in roll-number order: a box for the mark, out
 * of the test's maximum, saved when the teacher moves on (Tab, Enter or a
 * click elsewhere), and an Absent button, saved at once. A mark shows at once
 * and is put back, with the reason beside the child, if the save is refused:
 * the sheet never shows a mark Rahat does not hold. A note beside a mark is
 * saved on its own, so a mark never wipes it (#99), and only the teacher sees
 * it. Published, the sheet is read-only.
 *
 * THE BUTTONS (the owner, 3 October and 29 October 2026). Publish, once every
 * child is done; then Share with parents; Unpublish to correct; Stop sharing.
 * A test parents saw before and the teacher unpublished to correct offers
 * "Publish and share again" first.
 *
 * KEEPING THE KEYBOARD'S PLACE (#121): a button that is saving ignores presses
 * (aria-disabled) instead of being disabled.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { releaseTest, saveMark, saveMarkNote, type ReleaseAction } from "@/app/actions/marks";
import { countSheet, formatMarks, parseMark, readyToPublish, type MarkValue, type TestState } from "@/lib/marks/sheet";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import type { SheetRow } from "../../read";
import { MARKS_COPY } from "../../copy";

const COPY = MARKS_COPY;

type Props = {
  slug: string;
  testId: string;
  maxMarks: number;
  state: TestState;
  /** The teacher may change marks and release the test. */
  mine: boolean;
  /** Parents saw this test before it was unpublished: offer "Publish and share again". */
  sharedBefore: boolean;
  rows: SheetRow[];
};

export default function TestSheet({ slug, testId, maxMarks, state, mine, sharedBefore, rows: initial }: Props) {
  const [rows, setRows] = useState(initial);
  useEffect(() => setRows(initial), [initial]);
  const counts = countSheet(rows.map((r) => r.mark));
  const editable = mine && state === "working";

  function update(studentId: string, change: Partial<SheetRow>) {
    setRows((rs) => rs.map((r) => (r.studentId === studentId ? { ...r, ...change } : r)));
  }

  return (
    <div className="mt-6">
      <p role="status" aria-live="polite" className="text-text text-[18px] tabular-nums">
        {rows.length === 0 ? COPY.test.noChildren : COPY.test.counts(counts)}
      </p>

      {mine ? <Release slug={slug} testId={testId} state={state} sharedBefore={sharedBefore} missing={counts.missing} ready={readyToPublish(counts)} /> : null}
      {!editable && state !== "working" ? <p className="mt-4 text-muted text-[15px]">{mine ? COPY.test.frozen : COPY.test.readOnly}</p> : null}

      {rows.length > 0 ? (
        <ol className="mt-6 divide-y divide-border rounded-md border border-border bg-bg">
          {rows.map((row) => (
            <Row
              key={row.studentId}
              row={row}
              slug={slug}
              testId={testId}
              maxMarks={maxMarks}
              editable={editable}
              onChange={update}
            />
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function Release({
  slug,
  testId,
  state,
  sharedBefore,
  missing,
  ready,
}: {
  slug: string;
  testId: string;
  state: TestState;
  sharedBefore: boolean;
  missing: number;
  ready: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [doing, setDoing] = useState<ReleaseAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const R = COPY.release;

  function run(action: ReleaseAction) {
    if (pending) return;
    setError(null);
    setDoing(action);
    startTransition(async () => {
      const result = await releaseTest(slug, { testId, action });
      setDoing(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }
  const busy = (a: ReleaseAction) => pending && doing === a;

  return (
    <div className="mt-6 rounded-md border border-border bg-bg px-5 py-4">
      {state === "working" ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {sharedBefore ? (
              <>
                <PrimaryButton type="button" busy={pending || !ready} onClick={() => run("publish_and_share")}>
                  {busy("publish_and_share") ? R.publishing : R.again}
                </PrimaryButton>
                <TextButton type="button" busy={pending || !ready} onClick={() => run("publish")}>
                  {busy("publish") ? R.publishing : R.publish}
                </TextButton>
              </>
            ) : (
              <PrimaryButton type="button" busy={pending || !ready} onClick={() => run("publish")}>
                {busy("publish") ? R.publishing : R.publish}
              </PrimaryButton>
            )}
          </div>
          <p className="mt-2 max-w-[60ch] text-muted text-[15px] leading-[1.5]">
            {ready ? (sharedBefore ? R.againHint : R.publishHint) : R.notReady(missing)}
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {state === "published" ? (
              <PrimaryButton type="button" busy={pending} onClick={() => run("share")}>
                {busy("share") ? R.sharing : R.share}
              </PrimaryButton>
            ) : null}
            <SecondaryButton type="button" busy={pending} onClick={() => run("unpublish")}>
              {busy("unpublish") ? R.unpublishing : R.unpublish}
            </SecondaryButton>
            {state === "shared" ? (
              <TextButton type="button" busy={pending} onClick={() => run("unshare")}>
                {busy("unshare") ? R.unsharing : R.unshare}
              </TextButton>
            ) : null}
          </div>
          <p className="mt-2 max-w-[60ch] text-muted text-[15px] leading-[1.5]">{state === "published" ? R.shareHint : R.unpublishHint}</p>
        </>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** What the box shows for a mark. */
function boxText(mark: MarkValue): string {
  return mark.kind === "marks" ? formatMarks(mark.value) : "";
}

function Row({
  row,
  slug,
  testId,
  maxMarks,
  editable,
  onChange,
}: {
  row: SheetRow;
  slug: string;
  testId: string;
  maxMarks: number;
  editable: boolean;
  onChange: (studentId: string, change: Partial<SheetRow>) => void;
}) {
  const [typed, setTyped] = useState(boxText(row.mark));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const fieldId = `mark-${row.studentId}`;
  const absent = row.mark.kind === "absent";
  const outOf = formatMarks(maxMarks);

  useEffect(() => setTyped(boxText(row.mark)), [row.mark]);

  function save(next: string | "absent") {
    const before = row.mark;
    const nextMark: MarkValue =
      next === "absent" ? { kind: "absent" } : next.trim() === "" ? { kind: "none" } : { kind: "marks", value: Number(next.trim()) };
    setError(null);
    onChange(row.studentId, { mark: nextMark });
    startTransition(async () => {
      const result = await saveMark(slug, { testId, studentId: row.studentId, mark: next });
      if (!result.ok) {
        onChange(row.studentId, { mark: before });
        setTyped(boxText(before));
        setError(result.error);
      }
    });
  }

  function commit() {
    if (pending || absent) return;
    const now = typed.trim();
    if (now === boxText(row.mark)) return;
    // Refused here first, in the same words the action uses, so a typo never shows as a mark.
    const parsed = parseMark(now, maxMarks);
    if (!parsed.ok) {
      const R = COPY.refusals;
      setError(
        parsed.why === "over_max" ? R.overMax(outOf) : parsed.why === "negative" ? R.negative : parsed.why === "too_precise" ? R.tooPrecise : R.notANumber,
      );
      return;
    }
    save(now);
  }

  return (
    <li className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 lg:grid-cols-[3.5rem_minmax(14rem,26rem)_auto] lg:items-center lg:px-5">
      <span className="pt-0.5 text-[15px] tabular-nums text-muted lg:pt-0">{row.rollNo ?? COPY.sheet.none}</span>
      <div className="min-w-0">
        <Note row={row} slug={slug} testId={testId} editable={editable} onChange={onChange} />
        {error ? (
          <p role="alert" className="mt-1 text-[15px] text-primary-hover">
            {error}
          </p>
        ) : null}
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-2 lg:col-span-1">
        {editable ? (
          <>
            <label htmlFor={fieldId} className="sr-only">
              {COPY.sheet.markLabel(row.name, outOf)}
            </label>
            <input
              id={fieldId}
              inputMode="decimal"
              autoComplete="off"
              value={absent ? "" : typed}
              placeholder={absent ? COPY.sheet.absent : ""}
              readOnly={absent}
              aria-invalid={error ? true : undefined}
              onChange={(e) => setTyped(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit();
                }
              }}
              className={`min-h-[44px] w-24 rounded-md border bg-bg px-3 text-right text-[18px] tabular-nums text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 read-only:opacity-70 ${
                error ? "border-primary-hover" : "border-edge"
              }`}
            />
            <span aria-hidden="true" className="text-[15px] text-muted">
              / {outOf}
            </span>
            <button
              type="button"
              aria-pressed={absent}
              aria-label={COPY.sheet.absentLabel(row.name)}
              aria-disabled={pending || undefined}
              onClick={() => {
                if (pending) return;
                save(absent ? "" : "absent");
              }}
              className={`min-h-[44px] rounded-md border px-3 text-[15px] font-medium transition-colors cursor-pointer aria-disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                absent ? "bg-primary text-on-primary border-primary" : "bg-bg text-text border-edge hover:border-muted"
              }`}
            >
              {COPY.sheet.absent}
            </button>
          </>
        ) : (
          <p className="text-[18px] tabular-nums text-text">
            {row.mark.kind === "marks" ? `${formatMarks(row.mark.value)} / ${outOf}` : row.mark.kind === "absent" ? COPY.sheet.absent : COPY.sheet.none}
          </p>
        )}
      </div>
    </li>
  );
}

function Note({
  row,
  slug,
  testId,
  editable,
  onChange,
}: {
  row: SheetRow;
  slug: string;
  testId: string;
  editable: boolean;
  onChange: (studentId: string, change: Partial<SheetRow>) => void;
}) {
  const N = COPY.sheet.note;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(row.note ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  // Into the box when it opens; back to the button that opened it when it closes.
  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) toggle.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // A note sits beside a mark: there is nothing to note before the child has one.
  const canNote = editable && (row.mark.kind !== "none" || row.note !== null);
  const fieldId = `mark-note-${row.studentId}`;

  function save() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await saveMarkNote(slug, { testId, studentId: row.studentId, note: draft });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const note = draft.trim().replace(/\s+/g, " ");
      onChange(row.studentId, { note: note === "" ? null : note });
      setDone(note === "" ? N.cleared : N.saved);
      setOpen(false);
    });
  }

  const nameLine = (
    <div className="flex min-h-[36px] flex-wrap items-center gap-x-3">
      <p className="text-[18px] font-medium text-text">{row.name}</p>
      {canNote && !open ? (
        <TextButton
          ref={toggle}
          type="button"
          onClick={() => {
            setDraft(row.note ?? "");
            setDone(null);
            setOpen(true);
          }}
          className="min-h-[36px] text-[15px]"
        >
          {row.note ? N.edit : N.add}
        </TextButton>
      ) : null}
      {done && !open ? (
        <span role="status" className="text-[15px] text-muted">
          {done}
        </span>
      ) : null}
    </div>
  );

  if (!open) {
    return (
      <>
        {nameLine}
        {row.note && editable ? <p className="text-[15px] text-muted">{row.note}</p> : null}
      </>
    );
  }

  return (
    <>
      {nameLine}
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor={fieldId} className="sr-only">
          {N.label(row.name)}
        </label>
        <input
          ref={input}
          id={fieldId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder={N.placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${fieldId}-hint${error ? ` ${fieldId}-error` : ""}`}
          className={`min-h-[44px] w-full max-w-[28rem] rounded-md border bg-bg px-3 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
            error ? "border-primary-hover" : "border-edge"
          }`}
        />
        <PrimaryButton type="submit" busy={pending}>
          {pending ? N.saving : N.save}
        </PrimaryButton>
        <TextButton type="button" onClick={() => setOpen(false)}>
          {N.cancel}
        </TextButton>
        <p id={`${fieldId}-hint`} className="w-full text-[15px] text-muted">
          {N.hint}
        </p>
        {error ? (
          <p id={`${fieldId}-error`} role="alert" className="w-full text-[15px] text-primary-hover">
            {error}
          </p>
        ) : null}
      </form>
    </>
  );
}
