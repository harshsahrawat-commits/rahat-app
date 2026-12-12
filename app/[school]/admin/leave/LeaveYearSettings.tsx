"use client";

/**
 * School set-up › Leave, "The leave year" (audit F-278; docs/leave.md): the
 * admin chooses the month each leave year begins, or the academic sessions,
 * and from how many days a leave gets a plan for the teacher's classes. When
 * a change to the leave year holds is the database's to decide
 * (set_leave_year()): the page only shows what it answered, read again with
 * the page.
 */

import { useId, useState } from "react";
import { setLeaveYear } from "@/app/actions/setup-leave";
import { saveLongLeavePlanDays } from "@/app/actions/setup-settings";
import { DEFAULT_SETTINGS } from "@/lib/settings/registry";
import type { Terms } from "@/lib/terms";
import { PrimaryButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { leaveSetupCopy } from "./copy";

export default function LeaveYearSettings({
  school,
  terms,
  month,
  planDays,
}: {
  school: string;
  /** The school's words for Class and Section. The copy is made here, in the browser. */
  terms: Terms;
  /** The month leave years begin in now, or the latest change waiting; null for the academic sessions. */
  month: number | null;
  /** The school's long_leave_plan_days, or null when it chose none. */
  planDays: number | null;
}) {
  const c = leaveSetupCopy(terms).year;
  const idBase = useId();
  const [begins, setBegins] = useState(month === null ? "session" : String(month));
  const [days, setDays] = useState(planDays === null ? "" : String(planDays));
  const yearAction = useSetupAction();
  const daysAction = useSetupAction();

  return (
    <div aria-label={c.formLabel} className="mt-6 flex flex-col gap-8">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (yearAction.pending) return;
          yearAction.run(() => setLeaveYear(school, begins), { doneMessage: c.saved });
        }}
      >
        <SelectField
          id={`${idBase}-begins`}
          label={c.begins}
          hint={c.beginsHint}
          value={begins}
          onChange={(e) => setBegins(e.target.value)}
          width={WIDTH.name}
        >
          <option value="session">{c.sessionOption}</option>
          {c.months.map((name, i) => (
            <option key={name} value={String(i + 1)}>
              {name}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PrimaryButton type="submit" busy={yearAction.pending}>
            {yearAction.pending ? c.saving : c.save}
          </PrimaryButton>
          <FormMessage error={yearAction.error} done={yearAction.done} />
        </div>
      </form>

      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (daysAction.pending) return;
          daysAction.run(() => saveLongLeavePlanDays(school, days), { doneMessage: c.saved });
        }}
      >
        <TextField
          id={`${idBase}-long`}
          label={c.longLeave}
          hint={c.longLeaveHint(DEFAULT_SETTINGS.longLeavePlanDays)}
          inputMode="numeric"
          value={days}
          placeholder={String(DEFAULT_SETTINGS.longLeavePlanDays)}
          onChange={(e) => setDays(e.target.value)}
          suffix={c.longLeaveDays}
          width={WIDTH.short}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PrimaryButton type="submit" busy={daysAction.pending}>
            {daysAction.pending ? c.saving : c.save}
          </PrimaryButton>
          <FormMessage error={daysAction.error} done={daysAction.done} />
        </div>
      </form>
    </div>
  );
}
