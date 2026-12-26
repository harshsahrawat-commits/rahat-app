"use client";

/**
 * A test's mark sheet and its release buttons, together, because Publish reads
 * the sheet: with a child still unmarked it says how many and asks first.
 *
 * THE SHEET. One row per child in roll-number order: a box for the mark, out
 * of the test's maximum, saved when the teacher moves on (Tab, Enter or a
 * click elsewhere), and an Absent button, saved at once. A mark shows at once
 * and is put back, with the reason beside the child, if the save is refused:
 * the sheet never shows a mark Rahat does not hold. A note beside a mark is
 * saved on its own, so a mark never wipes it (#99), and only the teacher sees
 * it. Published, the sheet is read-only.
 *
 * THE BUTTONS (the owner, 3 October and 29 October 2026). Publish; then Share
 * with parents; Unpublish to correct; Stop sharing. A test parents saw before
 * and the teacher unpublished to correct offers "Publish and share again"
 * first. With children unmarked, Publish asks "Publish anyway?" and those
 * children stay blank; a test never published has Delete, whose box (the
 * shared ConfirmDelete, which every delete opens first) names the marks that
 * go with it (Harsh, 22 December 2026, audit F-268).
 *
 * CHILDREN LEFT OUT (#1672). A child of the class whose marks the school has
 * someone else enter, or see, is not a row here: the page says how many there
 * are and why, and never whether they have a mark: Publish asks about the
 * children listed alone, and Delete says that any mark of the others goes too.
 * With no row at all there is nothing here to publish.
 *
 * SPEAKING MARKS (voice V3): above the rows, "Speak marks" fills the sheet
 * from what the teacher says (SpeakMarks.tsx). A spoken mark is saved exactly
 * as a typed one, shown at once and put back if refused; in roll order the
 * row it fills next is highlighted. It shows only where the server can hear
 * (Sarvam's key is set), so the live site shows nothing until voice is on.
 *
 * KEEPING THE KEYBOARD'S PLACE (#121): a button that is saving ignores presses
 * (aria-disabled) instead of being disabled.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteTest, releaseTest, saveMark, saveMarkNote, type ReleaseAction } from "@/app/actions/marks";
import { countSheet, followSheet, formatMarks, parseMark, type MarkValue, type PublishQuestion, type TestState } from "@/lib/marks/sheet";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import type { LeftOut, SheetRow } from "../../read";
import { MARKS_COPY } from "../../copy";
import SpeakMarks from "./SpeakMarks";
import SpeakIntoBox, { useSpeakIntoBox } from "@/components/speech/SpeakIntoBox";
import { FIELD_LIMITS } from "@/lib/text-input";

/** Speak into a note: the school, and the sheet's children, against whom a heard name is written as the school writes it. */
type NoteVoice = { schoolId: string; known: readonly string[]; asksNames: boolean };

const COPY = MARKS_COPY;

type Props = {
  slug: string;
  /** The school's id, which the speech route checks the teacher belongs to. */
  schoolId: string;
  /** This server can hear (Sarvam's key is set): only then is "Speak marks" shown. */
  voiceOn: boolean;
  /** Whether a spoken name that fits no child is asked about (HEARD_NAMES). */
  asksNames: boolean;
  testId: string;
  maxMarks: number;
  state: TestState;
  /** The teacher may change marks and release the test. */
  mine: boolean;
  /** Parents saw this test before it was unpublished: offer "Publish and share again". */
  sharedBefore: boolean;
  /** The test was published at some time: it is kept for good, so no Delete (Harsh, 22 December 2026, audit F-268). */
  everPublished: boolean;
  /** The test's name, for the question before a delete. */
  testName: string;
  /** Where the teacher goes once the test is deleted: the group's tests. */
  afterDelete: string;
  rows: SheetRow[];
  /** Children of the class who aren't rows, because someone else enters (or sees) their marks (#1672). */
  elsewhere: number;
  /** Those children by name, on a sheet the teacher can still fill: known when she says a name, never listed. */
  leftOut: LeftOut[];
};

export default function TestSheet({ slug, schoolId, voiceOn, asksNames, testId, maxMarks, state, mine, sharedBefore, everPublished, testName, afterDelete, rows: initial, elsewhere, leftOut }: Props) {
  const [rows, setRowsState] = useState(initial);
  // The rows as they stand this moment: spoken marks can arrive two at once, before React draws the first.
  const rowsNow = useRef(initial);
  const setRows = useCallback((next: SheetRow[]) => {
    rowsNow.current = next;
    setRowsState(next);
  }, []);
  // Marks shown before the server has them, by child. Saves run one after
  // another, and the first answer brings fresh rows without the marks still
  // waiting, so each stays shown over the fresh rows until its own answer.
  const unsaved = useRef(new Map<string, { mark: MarkValue; token: object }>());
  // The rows as the server last sent them: what a mark that was not saved is put back to.
  const serverRows = useRef(initial);
  useEffect(() => {
    serverRows.current = initial;
    setRows(
      initial.map((r) => {
        const waiting = unsaved.current.get(r.studentId);
        return waiting ? { ...r, mark: waiting.mark } : r;
      }),
    );
  }, [initial, setRows]);
  const counts = countSheet(
    rows.map((r) => r.mark),
    elsewhere,
  );
  // The class's children, so a name spoken into a note is written as the school writes it (#1550), and "Sweta" is
  // never written as Shweta because Sweta's marks are someone else's to enter (#1672).
  const sheetNames = [...rows, ...leftOut].map((r) => r.name).join("\n");
  const noteVoice = useMemo(() => (voiceOn ? { schoolId, known: sheetNames.split("\n"), asksNames } : null), [voiceOn, schoolId, sheetNames, asksNames]);
  const editable = mine && state === "working";
  const [next, setNext] = useState<string | null>(null);
  // How many marks have been spoken for each child: a spoken one resets the box, also when it is the mark already there.
  const [spokenFor, setSpokenFor] = useState<Record<string, number>>({});

  // The boxes holding a value that is not a mark (25 out of 20), by child, noted as each letter is typed: leaving
  // the box and pressing Publish are one press, so the press must see it at once (#1782).
  const refused = useRef(new Map<string, string>());
  // Draws the sheet again when a box starts or stops holding such a value, so the line naming it follows.
  const [, setRefusals] = useState(0);
  const onBox = useCallback((studentId: string, refusedFor: string | null) => {
    if ((refused.current.get(studentId) ?? null) === refusedFor) return;
    if (refusedFor === null) refused.current.delete(studentId);
    else refused.current.set(studentId, refusedFor);
    setRefusals((n) => n + 1);
  }, []);
  const refusedName = useCallback(() => refused.current.values().next().value ?? null, []);

  const update = useCallback(
    (studentId: string, change: Partial<SheetRow>) => setRows(rowsNow.current.map((r) => (r.studentId === studentId ? { ...r, ...change } : r))),
    [setRows],
  );

  /**
   * Shows a mark at once and keeps it shown until its save answers. The
   * returned function lets go once it has: for a mark not saved, when no later
   * save for the same child is waiting, the row goes back to the mark the
   * server last sent (never to another mark still unsaved), and that mark is
   * returned; otherwise null.
   */
  const hold = useCallback(
    (studentId: string, mark: MarkValue) => {
      const token = {};
      unsaved.current.set(studentId, { mark, token });
      update(studentId, { mark });
      return (saved: boolean): MarkValue | null => {
        if (unsaved.current.get(studentId)?.token === token) unsaved.current.delete(studentId);
        if (saved || unsaved.current.has(studentId)) return null;
        const held: MarkValue = serverRows.current.find((r) => r.studentId === studentId)?.mark ?? { kind: "none" };
        update(studentId, { mark: held });
        return held;
      };
    },
    [update],
  );

  /** A spoken mark, saved as a typed one is: shown at once, put back if refused or if it never reached Rahat. The words why, or null. */
  const saveSpoken = useCallback(
    async (studentId: string, mark: string): Promise<string | null> => {
      if (!rowsNow.current.some((r) => r.studentId === studentId)) return COPY.refusals.notInClass;
      const spoken: MarkValue = mark === "absent" ? { kind: "absent" } : mark.trim() === "" ? { kind: "none" } : { kind: "marks", value: Number(mark) };
      setSpokenFor((was) => ({ ...was, [studentId]: (was[studentId] ?? 0) + 1 }));
      const release = hold(studentId, spoken);
      let result: Awaited<ReturnType<typeof saveMark>>;
      try {
        result = await saveMark(slug, { testId, studentId, mark });
      } catch {
        // The connection dropped (the school's Wi-Fi blinked): nothing reached Rahat.
        release(false);
        return COPY.refusals.tryAgain;
      }
      release(result.ok);
      return result.ok ? null : result.error;
    },
    [hold, slug, testId],
  );
  const currentRows = useCallback(() => rowsNow.current, []);

  return (
    <div className="mt-6">
      <p role="status" aria-live="polite" className="text-text text-[18px] tabular-nums">
        {rows.length > 0 ? COPY.test.counts(counts) : elsewhere > 0 ? null : COPY.test.noChildren}
      </p>
      {elsewhere > 0 ? (
        <p className="mt-1 max-w-[70ch] text-muted text-[15px] leading-[1.5]">{COPY.test.notListed(elsewhere, { enters: mine, publishes: state === "working" && rows.length > 0 })}</p>
      ) : null}

      {mine ? (
        <Release
          slug={slug}
          testId={testId}
          state={state}
          sharedBefore={sharedBefore}
          missing={counts.missing}
          ready={counts.total > 0}
          canDelete={!everPublished}
          testName={testName}
          marks={counts.marked + counts.absent}
          elsewhere={elsewhere}
          afterDelete={afterDelete}
          refusedName={refusedName}
        />
      ) : null}
      {!editable && state !== "working" ? <p className="mt-4 text-muted text-[15px]">{mine ? COPY.test.frozen : COPY.test.readOnly}</p> : null}

      {voiceOn && editable && rows.length > 0 ? (
        <SpeakMarks schoolId={schoolId} asksAbout={asksNames ? testId : null} rows={rows} leftOut={leftOut} currentRows={currentRows} maxMarks={maxMarks} save={saveSpoken} onNext={setNext} />
      ) : null}

      {rows.length > 0 ? (
        <ol className="mt-6 divide-y divide-border rounded-md border border-border bg-bg">
          {rows.map((row) => (
            <Row
              key={row.studentId}
              row={row}
              spoken={spokenFor[row.studentId] ?? 0}
              voice={noteVoice}
              next={editable && row.studentId === next}
              slug={slug}
              testId={testId}
              maxMarks={maxMarks}
              editable={editable}
              onChange={update}
              onHold={hold}
              onBox={onBox}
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
  canDelete,
  testName,
  marks,
  elsewhere,
  afterDelete,
  refusedName,
}: {
  slug: string;
  testId: string;
  state: TestState;
  sharedBefore: boolean;
  /** Children with neither a mark nor Absent: Publish asks first while there are any. */
  missing: number;
  /** The test has children to publish for. */
  ready: boolean;
  canDelete: boolean;
  testName: string;
  /** Marks given so far (a number or Absent), named in the question before a delete. */
  marks: number;
  /** Children who aren't rows (#1672): a delete takes any mark of theirs as well. */
  elsewhere: number;
  afterDelete: string;
  /** The first child whose box holds a value that is not a mark, or null. */
  refusedName: () => string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [doing, setDoing] = useState<ReleaseAction | "delete" | null>(null);
  // A Publish that waits for "Publish anyway", while children have no mark (Harsh, 22 December 2026, audit F-268, pick b),
  // with the number asked about: the page's own count first, the database's when Publish found another.
  const [asking, setAsking] = useState<PublishQuestion<ReleaseAction> | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A refused delete shows in the box, which stays open, not under the buttons behind it.
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const R = COPY.release;
  // A Publish that was stopped because a box holds a refused value: the line naming the child shows until it is put right.
  const [stopped, setStopped] = useState(false);
  const stoppedFor = stopped ? refusedName() : null;
  // Once put right the stop is over, so a half-typed mark later ("14.") does not bring the line back.
  if (stopped && stoppedFor === null) setStopped(false);
  function stop(action: ReleaseAction) {
    const stops = (action === "publish" || action === "publish_and_share") && refusedName() !== null;
    setStopped(stops);
    if (stops) setError(null);
    return stops;
  }
  // The sheet's count as it stands when Publish answers, not as it stood when it was pressed (#1757).
  const missingNow = useRef(missing);
  missingNow.current = missing;
  // A mark typed while the question is open changes its number (part 55's review of #1740).
  useEffect(() => {
    setAsking((question) => followSheet(question, missing));
  }, [missing]);

  // The number the question showed when a press on its button began. Leaving a mark's box comes between that and the
  // click, and can raise the number: the teacher has not agreed to the new one.
  const shownAtPress = useRef(0);
  // `confirmedBlanks`: how many children with no mark the teacher agreed to publish (0 when none was asked about).
  function run(action: ReleaseAction, confirmedBlanks?: number) {
    if (pending || stop(action)) return;
    setError(null);
    setAsking(null);
    setDoing(action);
    startTransition(async () => {
      const result = await releaseTest(slug, { testId, action, confirmedBlanks });
      setDoing(null);
      if (!result.ok) {
        // Publish found blanks this page did not ask about: ask again with the database's number, and show them.
        if (result.blanks !== undefined) {
          setAsking({ action, blanks: result.blanks, seen: missingNow.current });
          router.refresh();
          return;
        }
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }
  // Publish at once when every child is done; otherwise say how many are blank and ask.
  function publish(action: ReleaseAction) {
    if (pending || stop(action)) return;
    if (missing > 0) {
      setError(null);
      setAsking({ action, blanks: missing, seen: missing });
      return;
    }
    run(action, 0);
  }
  function remove() {
    if (pending) return;
    setError(null);
    setDeleteError(null);
    setDoing("delete");
    startTransition(async () => {
      const result = await deleteTest(slug, { testId });
      if (!result.ok) {
        setDoing(null);
        setDeleteError(result.error);
        return;
      }
      // A full page load: a move inside the page right after a save can stall on the old page, showing a test that is gone (#252).
      window.location.assign(afterDelete);
    });
  }
  const busy = (a: ReleaseAction) => pending && doing === a;

  return (
    <div className="mt-6 rounded-md border border-border bg-bg px-5 py-4">
      {state === "working" ? (
        <>
          {asking ? (
            <div role="group" aria-labelledby="publish-gaps">
              <p id="publish-gaps" className="text-text text-[18px]">
                {asking.blanks === 0 ? R.noGaps(elsewhere) : R.gaps(asking.blanks)}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <PrimaryButton
                  type="button"
                  busy={pending}
                  onPointerDown={() => (shownAtPress.current = asking.blanks)}
                  onClick={(e) => {
                    // A press from the keyboard (detail 0) left the box before it reached the button.
                    if (e.detail > 0 && asking.blanks > shownAtPress.current) return;
                    run(asking.action, asking.blanks);
                  }}
                >
                  {/* "Publish anyway" keeps the button's width, so a shorter word never slides it from under the mouse (#1757). */}
                  <span className="grid">
                    <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                      {R.anyway}
                    </span>
                    <span className="col-start-1 row-start-1">
                      {busy(asking.action) ? R.publishing : asking.blanks > 0 ? R.anyway : asking.action === "publish_and_share" ? R.again : R.publish}
                    </span>
                  </span>
                </PrimaryButton>
                <TextButton type="button" busy={pending} onClick={() => setAsking(null)}>
                  {R.back}
                </TextButton>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {sharedBefore ? (
                <>
                  <PrimaryButton type="button" busy={pending || !ready} onClick={() => publish("publish_and_share")}>
                    {busy("publish_and_share") ? R.publishing : R.again}
                  </PrimaryButton>
                  <TextButton type="button" busy={pending || !ready} onClick={() => publish("publish")}>
                    {busy("publish") ? R.publishing : R.publish}
                  </TextButton>
                </>
              ) : (
                <PrimaryButton type="button" busy={pending || !ready} onClick={() => publish("publish")}>
                  {busy("publish") ? R.publishing : R.publish}
                </PrimaryButton>
              )}
              {canDelete ? (
                <ConfirmDelete
                  label={R.delete}
                  ariaLabel={R.deleteAria(testName)}
                  what={testName}
                  note={R.deleteNote(marks, elsewhere)}
                  confirmLabel={R.deleteConfirm}
                  pendingLabel={R.deleting}
                  pending={pending && doing === "delete"}
                  error={deleteError}
                  onCancel={() => setDeleteError(null)}
                  onConfirm={remove}
                />
              ) : null}
            </div>
          )}
          {asking ? null : (
            <p className="mt-2 max-w-[60ch] text-muted text-[15px] leading-[1.5]">
              {missing === 0 ? (sharedBefore ? R.againHint : R.publishHint) : R.notReady(missing)}
            </p>
          )}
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
      {stoppedFor ? (
        <p role="alert" className="mt-2 text-[15px] text-primary-hover">
          {R.boxRefused(stoppedFor)}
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
  spoken,
  voice,
  next,
  slug,
  testId,
  maxMarks,
  editable,
  onChange,
  onHold,
  onBox,
}: {
  row: SheetRow;
  /** How many marks have been spoken for this child. */
  spoken: number;
  /** The school, where the server can hear: Speak into the note (voice V5), and the sheet's children's names. */
  voice: NoteVoice | null;
  /** Roll order fills this row next when a bare mark is spoken. */
  next: boolean;
  slug: string;
  testId: string;
  maxMarks: number;
  editable: boolean;
  onChange: (studentId: string, change: Partial<SheetRow>) => void;
  /** Shows a mark until its save answers; the function it returns lets go, putting the server's mark back if not saved (and returning it). */
  onHold: (studentId: string, mark: MarkValue) => (saved: boolean) => MarkValue | null;
  /** Says whether the box now holds a value that is not a mark: the child's name if so, else null. */
  onBox: (studentId: string, refusedFor: string | null) => void;
}) {
  const [typed, setTyped] = useState(boxText(row.mark));
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(0);
  // A press of Absent still on its way stops a second press only while nothing has been sent for the child since:
  // never for a typed mark still saving (#1792).
  const [absentGoing, setAbsentGoing] = useState(false);
  const absentSave = useRef(0);
  const fieldId = `mark-${row.studentId}`;
  const absent = row.mark.kind === "absent";
  const outOf = formatMarks(maxMarks);

  // Only when the saved mark itself changes, or a mark is spoken for this child: every save draws the sheet again with new rows, and that must not wipe
  // what the teacher is typing, or has been refused, in another child's box (#1782).
  const saved = `${row.mark.kind} ${boxText(row.mark)}`;
  const markNow = useRef(row.mark);
  markNow.current = row.mark;
  useEffect(() => {
    setTyped(boxText(markNow.current));
    onBox(row.studentId, null);
  }, [saved, spoken, row.studentId, onBox]);
  // A child who leaves the sheet takes the refused value with them.
  useEffect(() => () => onBox(row.studentId, null), [row.studentId, onBox]);

  function save(next: string | "absent") {
    const nextMark: MarkValue =
      next === "absent" ? { kind: "absent" } : next.trim() === "" ? { kind: "none" } : { kind: "marks", value: Number(next.trim()) };
    setError(null);
    const release = onHold(row.studentId, nextMark);
    const mine = ++sent.current;
    startTransition(async () => {
      const result = await saveMark(slug, { testId, studentId: row.studentId, mark: next });
      if (mine === absentSave.current) setAbsentGoing(false);
      const putBack = release(result.ok);
      // A refusal of an older value says nothing about the one sent after it.
      if (!result.ok && mine === sent.current) {
        if (putBack) setTyped(boxText(putBack));
        setError(result.error);
      }
    });
  }

  // A value changed while an earlier one is still saving is sent too (#1784): saves run one after another, in the
  // order sent, and Publish runs after them.
  function commit() {
    if (absent) return;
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
    // 14.0 and 014 are the 14 already shown, or already on its way.
    if (parsed.value !== null && row.mark.kind === "marks" && parsed.value === row.mark.value) {
      setError(null);
      return;
    }
    save(now);
  }

  return (
    <li
      aria-current={next ? "step" : undefined}
      className={`grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 lg:grid-cols-[3.5rem_minmax(14rem,26rem)_auto] lg:items-center lg:px-5 ${next ? "bg-primary-tint" : ""}`}
    >
      <span className="pt-0.5 text-[15px] tabular-nums text-muted lg:pt-0">
        {row.rollNo ?? COPY.sheet.none}
        {next ? <span className="block text-[13px] font-medium text-primary-hover">{COPY.speak.next}</span> : null}
      </span>
      <div className="min-w-0">
        <Note row={row} voice={voice} slug={slug} testId={testId} editable={editable} onChange={onChange} />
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
              onChange={(e) => {
                setTyped(e.target.value);
                onBox(row.studentId, parseMark(e.target.value, maxMarks).ok ? null : row.name);
              }}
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
              aria-disabled={absentGoing || undefined}
              onClick={() => {
                if (absentGoing && absentSave.current === sent.current) return;
                setAbsentGoing(true);
                absentSave.current = sent.current + 1;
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
            {row.mark.kind === "marks" ? `${formatMarks(row.mark.value)} / ${outOf}` : row.mark.kind === "absent" ? COPY.sheet.absent : row.blank ? COPY.sheet.noMark : COPY.sheet.none}
          </p>
        )}
      </div>
    </li>
  );
}

function Note({
  row,
  voice,
  slug,
  testId,
  editable,
  onChange,
}: {
  row: SheetRow;
  voice: NoteVoice | null;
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
      <NoteForm
        testId={testId}
        row={row}
        voice={voice}
        input={input}
        draft={draft}
        setDraft={setDraft}
        pending={pending}
        error={error}
        onSave={save}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

/**
 * The open note's box. It is drawn only while the note is open, so its
 * microphone (Speak, voice V5) lives only as long: closing the note any way,
 * a save included, stops listening and drops words still on their way.
 */
function NoteForm({
  testId,
  row,
  voice,
  input,
  draft,
  setDraft,
  pending,
  error,
  onSave,
  onCancel,
}: {
  testId: string;
  row: SheetRow;
  voice: NoteVoice | null;
  input: React.RefObject<HTMLInputElement | null>;
  draft: string;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  pending: boolean;
  error: string | null;
  onSave: () => void;
  onCancel: () => void;
}) {
  const N = COPY.sheet.note;
  const fieldId = `mark-note-${row.studentId}`;
  // The child's name is sent so Sarvam spells it as the register spells it.
  const names = useMemo(() => [row.name], [row.name]);
  const asksNames = voice?.asksNames ?? false;
  const asks = useMemo(() => (asksNames ? { kind: "note" as const, testId, studentId: row.studentId } : null), [asksNames, testId, row.studentId]);
  const spoken = useSpeakIntoBox({ voice, names, known: voice?.known, asks, max: FIELD_LIMITS.notes, value: draft, onChange: setDraft, busy: pending });

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        // Words still being written down go in first; she saves again once they are there.
        if (spoken.stillHearing()) return;
        onSave();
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
        maxLength={FIELD_LIMITS.notes}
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
      <TextButton type="button" onClick={onCancel}>
        {N.cancel}
      </TextButton>
      <div className="w-full">
        <SpeakIntoBox box={spoken} />
      </div>
      <p id={`${fieldId}-hint`} className="w-full text-[15px] text-muted">
        {N.hint}
      </p>
      {error ? (
        <p id={`${fieldId}-error`} role="alert" className="w-full text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </form>
  );
}
