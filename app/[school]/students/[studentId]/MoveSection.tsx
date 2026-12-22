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
 * says so without refusing.
 *
 * The page leaves the part out for everyone else, for a child whose place
 * already has a last day, and while a planned move waits; a move recorded
 * ahead or planned shows beside the child's Section instead.
 */

import { useState } from "react";
import { moveToSection } from "@/app/actions/section-move";
import Button from "@/components/ui/Button";
import { isFull } from "@/lib/admissions/sections";
import { COULDNT_REACH } from "@/lib/documents/words";
import { isValidISODate } from "@/lib/dates";
import { dayWithWeekday } from "@/lib/school/dates";
import type { SectionMove } from "@/lib/school/section-move";
import { FIELD_LIMITS } from "@/lib/text-input";
import type { Terms } from "@/lib/terms";
import { TextButton } from "../../admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "../../admin/ui/fields";
import { moveCopy } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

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

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !to) return;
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
          {to ? (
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
            <Button type="submit" busy={busy} disabled={!to || firstDay === ""}>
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
