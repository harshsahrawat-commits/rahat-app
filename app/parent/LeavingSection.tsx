"use client";

/**
 * "Leaving the school" on a child's page for parents (docs/leaving-plan.md,
 * Part 1): "Inform school", with his last day, the reason
 * and, if they like, the new school. Any day from today on is kept, however
 * far ahead: a notice is never turned away (the plan's reading 4). Once told,
 * the part shows the notice and "Take back" until the office records the
 * leaving; then it says the school has recorded it. A leaving the office
 * recorded with no notice from the family (after a phone call) shows the same
 * way, in place of the form (leaving-view.ts, #1131).
 *
 * It loads on its own, as every section of the page does, and reads again
 * after a telling or a taking back. Each telling carries its own key, so a
 * second press of the same form tells once.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { FAMILY_NOTICE_WORDS as W, FAMILY_REASON_MAX, NEW_SCHOOL_MAX } from "@/lib/leaving/family-notice";
import { istDayOf } from "@/lib/admissions/status-view";
import { PROSE } from "@/lib/page-frame";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { PARENT_COPY } from "./copy";
import { fetchChildLeaving, takeBackLeaving, tellSchoolLeaving, type FamilyLeavingNotice } from "./parent-api";
import type { Loaded } from "./parent-view";
import { leavingShows } from "./leaving-view";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export default function LeavingSection({
  studentId,
  childName,
  recordedLastDay,
}: {
  studentId: string;
  childName: string;
  /** The last day the office recorded for him (parent_children_display()), empty while none: then the part says so in place of the form (#1131). */
  recordedLastDay: string | null;
}) {
  const [result, setResult] = useState<Loaded<{ today: string; notices: FamilyLeavingNotice[] }> | null>(null);
  const read = useCallback(() => fetchChildLeaving(studentId), [studentId]);
  const reread = useCallback(() => {
    void read().then((next) => {
      if (next.ok) setResult(next);
    });
  }, [read]);
  useEffect(() => {
    let live = true;
    void read().then((next) => {
      if (live) setResult(next);
    });
    return () => {
      live = false;
    };
  }, [read]);

  return (
    <section id="leaving" aria-labelledby="leaving-heading" className="scroll-mt-6">
      <h2 id="leaving-heading" className={H2}>
        {W.heading}
      </h2>
      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <LeavingPanel
          studentId={studentId}
          first={childName}
          today={result.value.today}
          notices={result.value.notices}
          recordedLastDay={recordedLastDay}
          onChanged={reread}
        />
      )}
    </section>
  );
}

function LeavingPanel({
  studentId,
  first,
  today,
  notices,
  recordedLastDay,
  onChanged,
}: {
  studentId: string;
  first: string;
  today: string;
  notices: FamilyLeavingNotice[];
  recordedLastDay: string | null;
  onChanged: () => void;
}) {
  const shows = leavingShows(notices, recordedLastDay);
  if (shows.kind === "recorded") {
    return <p className={`mt-3 text-[18px] leading-[1.5] text-text ${PROSE}`}>{W.recorded(first, dayWithWeekday(shows.day) ?? shows.day)}</p>;
  }
  if (shows.kind === "open") return <OpenNotice studentId={studentId} first={first} notice={shows.notice} onChanged={onChanged} />;
  return <TellForm studentId={studentId} first={first} today={today} onChanged={onChanged} />;
}

function OpenNotice({ studentId, first, notice, onChanged }: { studentId: string; first: string; notice: FamilyLeavingNotice; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toldOn = istDayOf(notice.toldAt);

  async function takeBack() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await takeBackLeaving(studentId, notice.id);
    setBusy(false);
    if (done.ok) {
      setAsking(false);
      onChanged();
      return;
    }
    setError(done.error);
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <p className={`text-[18px] leading-[1.5] text-text ${PROSE}`}>{W.told(first, dayWithWeekday(notice.lastDay) ?? notice.lastDay)}</p>
      <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{W.toldBy(notice.toldByName, dayInWords(toldOn) ?? toldOn)}</p>
      <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{W.yourReason(notice.reason)}</p>
      {notice.newSchool ? <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{W.theNewSchool(notice.newSchool)}</p> : null}
      {asking ? (
        <div className="mt-2 flex max-w-[44rem] flex-col gap-3 rounded-md border border-edge bg-bg p-4">
          <p className="text-[15px] leading-[1.5] text-text">{W.takeBackSure(first)}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={busy} onClick={() => void takeBack()}>
              {busy ? W.takingBack : W.takeBackYes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {W.keep}
            </TextButton>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <SecondaryButton type="button" onClick={() => setAsking(true)}>
            {W.takeBack}
          </SecondaryButton>
        </div>
      )}
      <FormMessage error={error} />
    </div>
  );
}

function TellForm({ studentId, first, today, onChanged }: { studentId: string; first: string; today: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [lastDay, setLastDay] = useState("");
  const [reason, setReason] = useState("");
  const [newSchool, setNewSchool] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field: string | null } | null>(null);
  const key = useRef<string | null>(null);

  async function tell(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    key.current ??= crypto.randomUUID();
    const done = await tellSchoolLeaving(studentId, { requestKey: key.current, lastDay, reason, newSchool });
    setBusy(false);
    if (done.ok) {
      key.current = null;
      onChanged();
      return;
    }
    setError({ text: done.error, field: done.field });
    // The other parent told the school first, or the office recorded it: show that notice in place of the form.
    if (done.stale) {
      key.current = null;
      onChanged();
    }
  }

  const at = (field: string) => (error?.field === field ? error.text : null);

  return (
    <>
      <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{W.intro(first)}</p>
      {open ? (
        <form noValidate onSubmit={(e) => void tell(e)} className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
          <TextField
            id="leaving-last-day"
            type="date"
            label={W.lastDay}
            value={lastDay}
            min={today}
            error={at("lastDay")}
            after={lastDay ? dayWithWeekday(lastDay) : null}
            readOnly={busy}
            width={WIDTH.date}
            onChange={(e) => {
              setLastDay(e.target.value);
              setError(null);
            }}
          />
          <TextField
            id="leaving-reason"
            label={W.reason}
            hint={W.reasonHint}
            value={reason}
            maxLength={FAMILY_REASON_MAX}
            error={at("reason")}
            readOnly={busy}
            width={WIDTH.wide}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
          />
          <TextField
            id="leaving-new-school"
            label={W.newSchool}
            hint={W.newSchoolHint}
            value={newSchool}
            maxLength={NEW_SCHOOL_MAX}
            error={at("newSchool")}
            readOnly={busy}
            width={WIDTH.wide}
            onChange={(e) => {
              setNewSchool(e.target.value);
              setError(null);
            }}
          />
          <p className="text-[15px] leading-[1.5] text-text">{W.sure}</p>
          <FormMessage error={error && !error.field ? error.text : null} />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={busy} disabled={lastDay === "" || reason.trim() === ""}>
              {busy ? W.sending : W.send}
            </PrimaryButton>
            <TextButton
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
            >
              {W.cancel}
            </TextButton>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <SecondaryButton type="button" aria-label={W.tellAria(first)} onClick={() => setOpen(true)}>
            {W.tell}
          </SecondaryButton>
        </div>
      )}
    </>
  );
}
