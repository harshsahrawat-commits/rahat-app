"use client";

/**
 * A child's leave on a page: the leaves the school holds, "Take back" or
 * "Back today" on each that still stands, "Give reason" on one told on
 * its first day without it, and the form that tells the school of a new one
 * (docs/children-leave.md). One panel for both sides:
 * the parent's page (app/parent/LeaveSection.tsx, through /api/parent) and
 * the child's page for staff (app/[school]/students/[studentId]/ChildLeaves.tsx,
 * through server actions), each passing how it tells and takes back. The
 * words differ by side (lib/children-leave/leave.ts); the rules are the
 * database's, checked here first so a refusal arrives beside its field.
 *
 * No Supabase and no server action here: the parent's pages may reach data
 * only through /api/parent (app/parent/parent-api.ts).
 */

import { useRef, useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { isValidISODate } from "@/lib/dates";
import {
  CHILD_LEAVE_WORDS as W,
  LEAVE_REASONS,
  LEAVE_WORDS_MAX,
  REASON_WORDS,
  checkReason,
  checkTelling,
  leaveDays,
  leaveLines,
  leaveRefusal,
  leaveStanding,
  leavesInOrder,
  reasonMayFollow,
  takeBackKind,
  waitsForReason,
  type ChildLeave,
  type LeaveReason,
  type LeaveSide,
} from "@/lib/children-leave/leave";
import { dayNoYearInWords, dayWithWeekday } from "@/lib/school/dates";

export type TellAnswer = { ok: true } | { ok: false; error: string; field?: string | null };
/** A telling; the reason is null only for a leave that starts today, its reason to follow. */
export type TellInput = { requestKey: string; startsOn: string; endsOn: string; reason: LeaveReason | null; words: string };
export type ReasonInput = { reason: LeaveReason; words: string };

type Props = {
  /** Which side is reading: it chooses the words, and whose name a parent sees for the school. */
  reader: LeaveSide;
  /** The child's first name. */
  child: string;
  /** Today in India, as the server says it. */
  today: string;
  leaves: readonly ChildLeave[];
  /** Whether the reader may tell the school of a leave and take one back. */
  mayChange: boolean;
  /**
   * After the child's last day: the reader may only give a reason still
   * waiting, and neither tells a new leave nor takes one back
   * (leavesAfterLastDay, lib/children-leave/leave.ts).
   */
  reasonsOnly?: boolean;
  /**
   * A member of staff who is also the child's parent: the database saves
   * what they tell as the family's, so the form says so and never promises
   * that only the school reads their words.
   */
  ownChild?: boolean;
  onTell: (telling: TellInput) => Promise<TellAnswer>;
  onTakeBack: (leaveId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Gives the reason of a leave told without one. */
  onGiveReason: (leaveId: string, given: ReasonInput) => Promise<TellAnswer>;
  /** Called after a telling or a taking back went through, to read the leaves again. */
  onChanged: () => void;
  /**
   * Lines the form shows under the days chosen: on the family's side, what the
   * leave would do to the child's attendance rule and any test inside it
   * (app/parent/attendance-rule-view.ts). Only words; they never stop a telling.
   */
  about?: (startsOn: string, endsOn: string) => readonly string[];
};

const ROW = "flex flex-wrap items-start justify-between gap-x-8 gap-y-2 py-4";

export default function LeavePanel({ reader, child, today, leaves, mayChange, reasonsOnly = false, ownChild = false, onTell, onTakeBack, onGiveReason, onChanged, about }: Props) {
  const words = reader === "family" ? W.parent : W.staff;
  const { standing, earlier } = leavesInOrder(leaves, today);
  const [telling, setTelling] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const asFamily = reader === "school" && ownChild;
  const openHint = asFamily ? W.staff.ownChild(child) : words.openHint;

  return (
    <div>
      {standing.length === 0 ? (
        <p className="mt-3 text-[18px] leading-[1.55] text-muted">{earlier.length > 0 ? words.noneNow(child) : words.none(child)}</p>
      ) : (
        <ul className="mt-3 max-w-[60rem] divide-y divide-border border-y border-border">
          {standing.map((leave) => (
            <LeaveRow
              key={leave.id}
              leave={leave}
              reader={reader}
              child={child}
              today={today}
              mayChange={mayChange}
              mayTakeBack={mayChange && !reasonsOnly}
              asFamily={asFamily}
              onTakeBack={onTakeBack}
              onGiveReason={onGiveReason}
              onDone={(said) => {
                setDone(said);
                onChanged();
              }}
            />
          ))}
        </ul>
      )}

      <p role="status" className={done ? "mt-3 text-[15px] text-text" : "sr-only"}>
        {done ?? ""}
      </p>

      {mayChange && !reasonsOnly ? (
        telling ? (
          <TellForm
            reader={reader}
            asFamily={asFamily}
            child={child}
            today={today}
            onTell={onTell}
            about={about}
            onCancel={() => setTelling(false)}
            onDone={(said) => {
              setTelling(false);
              setDone(said);
              onChanged();
            }}
          />
        ) : (
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <SecondaryButton
              type="button"
              aria-label={words.openAria(child)}
              onClick={() => {
                setDone(null);
                setTelling(true);
              }}
            >
              {words.open}
            </SecondaryButton>
            {openHint ? <span className="text-[15px] text-muted">{openHint}</span> : null}
          </div>
        )
      ) : null}

      {earlier.length > 0 ? (
        <details className="mt-6">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-text underline decoration-muted/40 underline-offset-4">
            {words.earlier}
          </summary>
          <ul className="mt-2 max-w-[60rem] divide-y divide-border border-y border-border">
            {earlier.map((leave) => {
              const lines = leaveLines(leave, reader);
              return (
                <li key={leave.id} className="py-3">
                  <p className="text-[15px] text-text tabular-nums">{lines.what}</p>
                  <p className="text-[15px] text-muted">{lines.detail.join(" · ")}</p>
                  {leave.note ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{W.quoted(leave.note)}</p> : null}
                  {leave.reasonNote ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{W.quoted(leave.reasonNote)}</p> : null}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/**
 * One leave that still stands, with "Take back" before it begins and
 * "Back today" once it has, and "Give reason" while it waits for one.
 */
function LeaveRow({
  leave,
  reader,
  child,
  today,
  mayChange,
  mayTakeBack,
  asFamily,
  onTakeBack,
  onGiveReason,
  onDone,
}: {
  leave: ChildLeave;
  reader: LeaveSide;
  child: string;
  today: string;
  mayChange: boolean;
  /** Whether "Take back" and "Back today" are offered: not after the child's last day. */
  mayTakeBack: boolean;
  asFamily: boolean;
  onTakeBack: Props["onTakeBack"];
  onGiveReason: Props["onGiveReason"];
  onDone: (said: string) => void;
}) {
  const words = reader === "family" ? W.parent : W.staff;
  const [asking, setAsking] = useState(false);
  const [giving, setGiving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lines = leaveLines(leave, reader);
  const kind = mayTakeBack ? takeBackKind(leave, today) : null;
  const days = leaveDays(leave.startsOn, leave.endsOn);

  async function takeBack() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const answer = await onTakeBack(leave.id);
    setBusy(false);
    if (!answer.ok) return setError(answer.error);
    setAsking(false);
    onDone(kind === "back" ? words.saidBack(child) : words.tookBack);
  }

  return (
    <li className={ROW}>
      <div className="min-w-0">
        <p className="text-[18px] font-medium text-text tabular-nums">
          {lines.what}
          {leaveStanding(leave, today) === "now" ? <span className="ml-3 text-[15px] font-normal text-muted">{W.standing.now}</span> : null}
        </p>
        <p className="mt-0.5 text-[15px] text-muted">{lines.detail.join(" · ")}</p>
        {leave.note ? <p className="mt-1 max-w-[70ch] text-[15px] leading-[1.5] text-text">{W.quoted(leave.note)}</p> : null}
        {leave.reasonNote ? <p className="mt-1 max-w-[70ch] text-[15px] leading-[1.5] text-text">{W.quoted(leave.reasonNote)}</p> : null}
        {mayChange && waitsForReason(leave) ? (
          giving ? (
            <ReasonForm
              reader={reader}
              asFamily={asFamily}
              onGive={(given) => onGiveReason(leave.id, given)}
              onCancel={() => setGiving(false)}
              onDone={() => {
                setGiving(false);
                onDone(reader === "family" ? W.parent.gaveReason(child) : W.staff.gaveReason);
              }}
            />
          ) : (
            <div className="mt-3">
              <SecondaryButton type="button" onClick={() => setGiving(true)}>
                {W.giveReason}
              </SecondaryButton>
            </div>
          )
        ) : null}
      </div>
      {kind === null ? null : asking ? (
        <div className="flex max-w-[34rem] flex-col gap-3 rounded-md border border-edge bg-bg p-4">
          <p className="text-[15px] leading-[1.5] text-text">
            {kind === "whole" ? words.takeBackSure(child, days) : words.isBackSure(child, dayNoYearInWords(today) ?? today)}
          </p>
          <FormMessage error={error} />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={busy} onClick={() => void takeBack()}>
              {busy ? W.working : kind === "whole" ? words.takeBackYes : words.isBackYes}
            </PrimaryButton>
            <TextButton
              type="button"
              busy={busy}
              onClick={() => {
                setAsking(false);
                setError(null);
              }}
            >
              {W.cancel}
            </TextButton>
          </div>
        </div>
      ) : (
        <SecondaryButton type="button" aria-label={kind === "whole" ? undefined : words.isBackAria(child)} onClick={() => setAsking(true)}>
          {kind === "whole" ? words.takeBack : words.isBack}
        </SecondaryButton>
      )}
    </li>
  );
}

/** The telling: the days, the reason and the words. One key for the form, so a repeated press tells once. */
function TellForm({
  reader,
  asFamily,
  child,
  today,
  onTell,
  about,
  onCancel,
  onDone,
}: {
  reader: LeaveSide;
  asFamily: boolean;
  child: string;
  today: string;
  onTell: Props["onTell"];
  about: Props["about"];
  onCancel: () => void;
  onDone: (said: string) => void;
}) {
  const words = reader === "family" ? W.parent : W.staff;
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);
  const [reason, setReason] = useState<LeaveReason | "">("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ error: string; field: string | null } | null>(null);
  const key = useRef<string | null>(null);

  const at = (field: string) => (refusal?.field === field ? refusal.error : null);
  /** A change to the telling is a new telling: it gets a new key, and the last refusal goes. */
  const changed = () => {
    key.current = null;
    setRefusal(null);
  };

  async function tell(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const checked = checkTelling({ startsOn, endsOn, reason, words: said }, today);
    if (!checked.ok) return setRefusal({ error: leaveRefusal(checked.hint, child), field: checked.field });
    key.current ??= crypto.randomUUID();
    setBusy(true);
    setRefusal(null);
    const { telling } = checked;
    const answer = await onTell({ requestKey: key.current, startsOn: telling.startsOn, endsOn: telling.endsOn, reason: telling.reason, words: telling.words ?? "" });
    setBusy(false);
    if (!answer.ok) return setRefusal({ error: answer.error, field: answer.field ?? null });
    onDone(words.done(child, leaveDays(telling.startsOn, telling.endsOn)));
  }

  const other = reason === "other";
  const notes = about && isValidISODate(startsOn) && isValidISODate(endsOn) ? about(startsOn, endsOn) : [];
  return (
    <form noValidate onSubmit={(e) => void tell(e)} className="mt-5 flex max-w-[60rem] flex-col gap-5 rounded-md border border-edge bg-bg p-5">
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <TextField
          id="child-leave-starts"
          type="date"
          label={W.startsOn}
          value={startsOn}
          min={today}
          error={at("startsOn")}
          after={startsOn ? dayWithWeekday(startsOn) : null}
          readOnly={busy}
          width={WIDTH.date}
          onChange={(e) => {
            const next = e.target.value;
            setStartsOn(next);
            // The last day follows the first while it would fall before it. Rahat sets no longest leave; the school year bounds it.
            if (isValidISODate(next) && (!endsOn || endsOn < next)) setEndsOn(next);
            changed();
          }}
        />
        <TextField
          id="child-leave-ends"
          type="date"
          label={W.endsOn}
          value={endsOn}
          min={isValidISODate(startsOn) ? startsOn : today}
          error={at("endsOn")}
          after={endsOn ? dayWithWeekday(endsOn) : null}
          readOnly={busy}
          width={WIDTH.date}
          onChange={(e) => {
            setEndsOn(e.target.value);
            changed();
          }}
        />
      </div>
      <p className="-mt-3 text-[15px] text-muted">{W.oneDayHint}</p>
      {notes.length > 0 ? (
        <ul aria-live="polite" className="-mt-2 flex flex-col gap-1 text-[16px] leading-[1.55] text-text">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      <ChoiceGroup
        name="child-leave-reason"
        legend={W.reason}
        options={LEAVE_REASONS.map((r) => ({ value: r, label: REASON_WORDS[r] }))}
        value={reason}
        readOnly={busy}
        onChange={(value) => {
          setReason(value as LeaveReason);
          changed();
        }}
      >
        {reasonMayFollow(startsOn, today) ? <p className="mt-2 text-[15px] text-muted">{words.reasonTodayHint}</p> : null}
        {at("reason") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {at("reason")}
          </p>
        ) : null}
      </ChoiceGroup>
      <TextAreaField
        id="child-leave-words"
        label={other ? W.wordsOther : W.words}
        hint={
          asFamily
            ? (other ? W.staff.ownWordsOtherHint : W.staff.ownWordsHint)(LEAVE_WORDS_MAX)
            : (other ? words.wordsOtherHint : words.wordsHint)(LEAVE_WORDS_MAX)
        }
        value={said}
        maxLength={LEAVE_WORDS_MAX}
        rows={3}
        error={at("words")}
        readOnly={busy}
        onChange={(e) => {
          setSaid(e.target.value);
          changed();
        }}
      />
      <FormMessage error={refusal && refusal.field === null ? refusal.error : null} />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {busy ? W.working : words.submit}
        </PrimaryButton>
        <TextButton type="button" busy={busy} onClick={onCancel}>
          {W.cancel}
        </TextButton>
      </div>
    </form>
  );
}

/** The reason of a leave told without one: one of the four, and words ("Other" needs a few). */
function ReasonForm({
  reader,
  asFamily,
  onGive,
  onCancel,
  onDone,
}: {
  reader: LeaveSide;
  asFamily: boolean;
  onGive: (given: ReasonInput) => Promise<TellAnswer>;
  onCancel: () => void;
  onDone: () => void;
}) {
  const words = reader === "family" ? W.parent : W.staff;
  const [reason, setReason] = useState<LeaveReason | "">("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ error: string; field: string | null } | null>(null);
  const at = (field: string) => (refusal?.field === field ? refusal.error : null);

  async function give(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const checked = checkReason({ reason, words: said });
    if (!checked.ok) return setRefusal({ error: leaveRefusal(checked.hint, ""), field: checked.field });
    setBusy(true);
    setRefusal(null);
    const answer = await onGive({ reason: checked.reason, words: checked.words ?? "" });
    setBusy(false);
    if (!answer.ok) return setRefusal({ error: answer.error, field: answer.field ?? null });
    onDone();
  }

  const other = reason === "other";
  return (
    <form noValidate onSubmit={(e) => void give(e)} className="mt-3 flex max-w-[48rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
      <ChoiceGroup
        name="child-leave-given-reason"
        legend={W.reason}
        options={LEAVE_REASONS.map((r) => ({ value: r, label: REASON_WORDS[r] }))}
        value={reason}
        readOnly={busy}
        onChange={(value) => {
          setReason(value as LeaveReason);
          setRefusal(null);
        }}
      >
        {at("reason") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {at("reason")}
          </p>
        ) : null}
      </ChoiceGroup>
      <TextAreaField
        id="child-leave-given-words"
        label={other ? W.wordsOther : W.words}
        hint={
          asFamily
            ? (other ? W.staff.ownWordsOtherHint : W.staff.ownWordsHint)(LEAVE_WORDS_MAX)
            : (other ? words.wordsOtherHint : words.wordsHint)(LEAVE_WORDS_MAX)
        }
        value={said}
        maxLength={LEAVE_WORDS_MAX}
        rows={2}
        error={at("words")}
        readOnly={busy}
        onChange={(e) => {
          setSaid(e.target.value);
          setRefusal(null);
        }}
      />
      <FormMessage error={refusal && refusal.field === null ? refusal.error : null} />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {busy ? W.working : W.giveReason}
        </PrimaryButton>
        <TextButton type="button" busy={busy} onClick={onCancel}>
          {W.cancel}
        </TextButton>
      </div>
    </form>
  );
}
