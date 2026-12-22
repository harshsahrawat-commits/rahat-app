"use client";

/**
 * "Move to another Section" on a child's record (docs/build-plan.md, 4.1):
 * whoever places children in the child's Section and another of the Class
 * this school year (the Section allotment teacher for the Class, or the
 * admin; lib/school/section-move.ts) picks the Section, the first day there
 * and, if they like, a roll number, then confirms once. From today the move
 * is made at once, because the child's place in the old Section ends the day
 * before; a later day saves a plan, which Rahat makes at the start of that
 * day and which can be called off until then (app/actions/section-move.ts,
 * PlannedMove.tsx).
 * Each Section says how full it is, as the admit page does, and a full one
 * says so without refusing. Once a Section and a day are chosen, the form
 * shows which of the child's groups end and which begin, and any reason the
 * move can't happen that day, before anyone confirms (the office release's
 * A4; the database works it out, app/actions/section-move.ts, previewMove).
 *
 * The page leaves the part out for everyone else, for a child whose place
 * already has a last day, and while a planned move waits; a move recorded
 * ahead or planned shows beside the child's Section instead.
 */

import { useEffect, useState } from "react";
import { moveToSection, previewMove } from "@/app/actions/section-move";
import Button from "@/components/ui/Button";
import { isFull } from "@/lib/admissions/sections";
import { COULDNT_REACH } from "@/lib/documents/words";
import { isValidISODate } from "@/lib/dates";
import { dayWithWeekday } from "@/lib/school/dates";
import type { MovePreview, SectionMove } from "@/lib/school/section-move";
import { FIELD_LIMITS } from "@/lib/text-input";
import type { Terms } from "@/lib/terms";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "../../admin/ui/fields";
import { moveCopy } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";
/** How long the form waits after the last change before it asks what the move would do. */
const PREVIEW_WAIT_MS = 300;

type Preview = { key: string; result: { ok: true; preview: MovePreview } | { ok: false; error: string } };

export default function MoveSection({
  school,
  studentId,
  first,
  move,
  today,
  terms,
}: {
  school: string;
  studentId: string;
  first: string;
  move: SectionMove;
  /** Today in India: a later first day plans the move rather than making it. */
  today: string;
  terms: Terms;
}) {
  const w = moveCopy(terms);
  const [asking, setAsking] = useState(false);
  const [toId, setToId] = useState(move.preselected ?? "");
  const to = move.targets.find((t) => t.id === toId) ?? null;
  const [firstDay, setFirstDay] = useState(move.firstDay);
  const [rollNo, setRollNo] = useState(to?.nextRoll ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggested = move.targets.find((t) => t.id === move.suggested) ?? null;
  // A later first day saves a plan for Rahat to make on that day.
  const later = isValidISODate(firstDay) && firstDay > today;
  // What the move would do to the child's groups, for the Section and day now chosen. Any real day is asked about,
  // one typed outside the box's limits too, so the page says why it can't be taken.
  const previewKey = asking && to && isValidISODate(firstDay) ? `${to.id}|${firstDay}` : null;
  const [preview, setPreview] = useState<Preview | null>(null);
  // Counts the person's "Try again" presses after a check that failed.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!previewKey) return;
    const [toSectionId, day] = previewKey.split("|");
    let stale = false;
    const timer = setTimeout(() => {
      void previewMove(school, { studentId, toSectionId, firstDay: day })
        .catch(() => null)
        .then((result) => {
          if (!stale) setPreview({ key: previewKey, result: result ?? { ok: false, error: COULDNT_REACH } });
        });
    }, PREVIEW_WAIT_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
      // An answer never outlives the choice it was for, so choosing the same again asks again.
      setPreview(null);
    };
  }, [previewKey, attempt, school, studentId]);
  const shown = preview && preview.key === previewKey ? preview.result : null;
  const day = dayWithWeekday(firstDay) ?? firstDay;

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !to || !shown?.ok) return;
    setBusy(true);
    setError(null);
    const done = await moveToSection(school, { studentId, toSectionId: to.id, firstDay, rollNo, plan: later }).catch(() => null);
    if (done?.ok) {
      // A plain reload, so the record shows the move: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  return (
    <section aria-labelledby="child-move" className="mt-10">
      <h2 id="child-move" className={H2}>
        {w.heading}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.intro(first, move.fromLabel)}</p>
      {asking ? (
        <form noValidate onSubmit={(e) => void confirm(e)} className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
          <SelectField
            id="move-section"
            label={w.section}
            hint={suggested ? w.suggested(suggested.label) : undefined}
            value={toId}
            onChange={(e) => {
              const next = move.targets.find((t) => t.id === e.target.value) ?? null;
              setToId(e.target.value);
              // The next roll number in the Section chosen, until the person types their own.
              setRollNo(next?.nextRoll ?? "");
              setError(null);
            }}
            disabled={busy}
            width={WIDTH.name}
          >
            {move.preselected ? null : (
              <option value="" disabled>
                {w.choose}
              </option>
            )}
            {move.targets.map((t) => (
              <option key={t.id} value={t.id}>
                {`${t.label} · ${w.seats(t.children, t.capacity)}`}
              </option>
            ))}
          </SelectField>
          {to && isFull(to) ? <p className="text-[15px] leading-[1.5] text-text">{w.full(to.label, to.children, to.capacity!)}</p> : null}
          {move.earliest === move.latest ? (
            // Only one day can be chosen (the school year's last day), so it is said, not asked.
            <div className="flex flex-col gap-1.5">
              <p className="text-[15px] font-medium text-text">{w.firstDay}</p>
              <p id="move-first-day" className="text-[15px] leading-[1.5] text-text">
                {firstDay === today ? w.today(dayWithWeekday(firstDay) ?? firstDay) : (dayWithWeekday(firstDay) ?? firstDay)}
              </p>
            </div>
          ) : (
            <TextField
              id="move-first-day"
              type="date"
              label={w.firstDay}
              value={firstDay}
              min={move.earliest}
              max={move.latest}
              onChange={(e) => {
                setFirstDay(e.target.value);
                setError(null);
              }}
              after={dayWithWeekday(firstDay)}
              readOnly={busy}
              width={WIDTH.date}
            />
          )}
          <TextField
            id="move-roll-no"
            label={w.rollNo}
            optional={w.optional}
            hint={to ? w.rollNoHint(to.label) : undefined}
            value={rollNo}
            maxLength={FIELD_LIMITS.rollNo}
            onChange={(e) => {
              setRollNo(e.target.value);
              setError(null);
            }}
            readOnly={busy}
            width={WIDTH.short}
          />
          {to && previewKey ? (
            <div aria-live="polite" className="flex flex-col gap-3 text-[15px] leading-[1.5] text-text">
              {!shown ? (
                <p className="text-muted">{w.checking}</p>
              ) : !shown.ok ? (
                <div className="flex flex-col items-start gap-2">
                  <p className={ALERT}>{shown.error === w.errors.tryAgain ? w.checkFailed : shown.error}</p>
                  <TextButton type="button" disabled={busy} onClick={() => setAttempt((n) => n + 1)}>
                    {w.checkAgain}
                  </TextButton>
                </div>
              ) : (
                <>
                  {shown.preview.ends.length === 0 && shown.preview.begins.length === 0 ? <p>{w.same(first)}</p> : null}
                  {shown.preview.ends.length > 0 ? <GroupList lead={w.leaves(first, day)} groups={shown.preview.ends} /> : null}
                  {shown.preview.begins.length > 0 ? (
                    <GroupList
                      lead={w.joins(first, day)}
                      groups={shown.preview.begins.map((g) => (g.from === firstDay ? g.label : w.joinsLater(g.label, dayWithWeekday(g.from) ?? g.from)))}
                    />
                  ) : null}
                  {shown.preview.withoutGroup.length > 0 ? <p>{w.withoutGroup(shown.preview.withoutGroup, first, to.label)}</p> : null}
                </>
              )}
            </div>
          ) : null}
          {to && !(shown && !shown.ok) ? (
            <p className="text-[15px] leading-[1.5] text-text">
              {later ? w.sureLater(first, move.fromLabel, to.label, dayWithWeekday(firstDay) ?? firstDay) : w.sure(first, move.fromLabel, to.label)}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className={ALERT}>
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" busy={busy} disabled={!to || firstDay === "" || !shown?.ok}>
              {busy ? w.moving : later ? w.plan : w.confirm}
            </Button>
            <TextButton
              type="button"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                setError(null);
              }}
            >
              {w.cancel}
            </TextButton>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <Button type="button" variant="secondary" onClick={() => setAsking(true)}>
            {w.move}
          </Button>
        </div>
      )}
    </section>
  );
}

/** A lead-in line and the groups under it, one to a line, since a group's name can hold a comma ("Hindi, 6-A"). */
function GroupList({ lead, groups }: { lead: string; groups: string[] }) {
  return (
    <div>
      <p>{lead}</p>
      <ul className="mt-1 list-disc pl-6">
        {groups.map((g, i) => (
          <li key={`${i}:${g}`}>{g}</li>
        ))}
      </ul>
    </div>
  );
}
