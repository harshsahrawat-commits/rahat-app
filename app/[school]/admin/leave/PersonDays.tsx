"use client";

/**
 * School set-up › Leave, "One person's days" (docs/leave.md,
 * leave_staff_days): for someone who joined partway through the year, or
 * took leave before the school used Rahat, their own days of each kind with
 * so many days a year for this leave year, and the days they had already
 * taken. Choosing a person opens their days (?person=); each kind is saved
 * on its own through set_leave_staff_days(), the admin's only way in.
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useId, useState } from "react";
import { setPersonLeaveDays } from "@/app/actions/setup-leave";
import type { Terms } from "@/lib/terms";
import { PrimaryButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { leaveSetupCopy, type LeaveSetupCopy } from "./copy";
import { daysHint } from "./days-hint";
import type { PersonDays as PersonDaysRow, StaffChoice } from "./read";

const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default function PersonDays({
  school,
  terms,
  staff,
  person,
  rows,
  usual,
  short,
  yearStartsOn,
  withOwn,
}: {
  school: string;
  /** The school's words for Class and Section. The copy is made here, in the browser: its small functions can't cross from the server page. */
  terms: Terms;
  staff: StaffChoice[];
  /** The person shown, or null before one is chosen. */
  person: StaffChoice | null;
  /** Their days of each kind with so many days a year. */
  rows: PersonDaysRow[];
  /** Each kind's usual days a year, by id. */
  usual: Record<string, number>;
  /** A short leave year, whose days are the kind's in proportion. */
  short: boolean;
  yearStartsOn: string;
  /** People with their own days this leave year. */
  withOwn: StaffChoice[];
}) {
  const copy = leaveSetupCopy(terms);
  const c = copy.person;
  const router = useRouter();
  const pathname = usePathname();
  const idBase = useId();

  return (
    <section aria-labelledby="leave-person" className="mt-16 min-w-0">
      <h2 id="leave-person" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {c.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{c.intro}</p>

      {staff.length === 0 ? (
        <p className="mt-6 text-[15px] text-muted">
          {c.noStaff}{" "}
          <Link href={`/${school}/admin/staff`} className={LINK}>
            {c.goToStaff}
          </Link>
        </p>
      ) : (
        <>
          <SelectField
            id={`${idBase}-person`}
            label={c.choose}
            frameClassName="mt-6"
            value={person?.id ?? ""}
            onChange={(e) => {
              const id = e.target.value;
              router.push(id ? `${pathname}?person=${encodeURIComponent(id)}#leave-person` : pathname);
            }}
          >
            <option value="">{c.choosePlaceholder}</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SelectField>

          {person ? (
            rows.length === 0 ? (
              <p className="mt-6 text-[15px] text-muted">{c.noYearly}</p>
            ) : (
              <ul aria-label={c.tableLabel(person.name)} className="mt-6 flex max-w-[60rem] flex-col gap-3">
                {rows.map((r) => (
                  <li key={r.typeId} className="rounded-md border border-border bg-surface px-4 py-3 sm:px-5">
                    <DaysRow
                      key={`${person.id}-${r.typeId}`}
                      school={school}
                      copy={copy}
                      person={person}
                      row={r}
                      usual={usual[r.typeId] ?? null}
                      short={short}
                      yearStartsOn={yearStartsOn}
                    />
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {withOwn.length > 0 ? (
            <div className="mt-8">
              <h3 className="text-[18px] font-medium leading-[1.4] text-text">{c.withOwn}</h3>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                {withOwn.map((s) => (
                  <li key={s.id}>
                    <Link href={`${pathname}?person=${encodeURIComponent(s.id)}#leave-person`} className={`${LINK} text-[15px]`}>
                      {s.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function DaysRow({
  school,
  copy,
  person,
  row,
  usual,
  short,
  yearStartsOn,
}: {
  school: string;
  copy: LeaveSetupCopy;
  person: StaffChoice;
  row: PersonDaysRow;
  usual: number | null;
  short: boolean;
  yearStartsOn: string;
}) {
  const c = copy.person;
  const storedDays = row.own === null ? "" : String(row.own);
  const storedBefore = row.before === 0 ? "" : String(row.before);
  const [days, setDays] = useState(storedDays);
  const [before, setBefore] = useState(storedBefore);
  // When the stored days change (this save), the boxes take them again. Done
  // here and not in this row's `key`, which would also throw away the
  // "saved" line the moment the page redraws after the save.
  const stored = `${storedDays}:${storedBefore}`;
  const [shown, setShown] = useState(stored);
  if (shown !== stored) {
    setShown(stored);
    setDays(storedDays);
    setBefore(storedBefore);
  }
  const action = useSetupAction();
  const idBase = useId();
  const sinceRahat = row.taken - row.before;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        action.run(() => setPersonLeaveDays(school, person.id, row.typeId, yearStartsOn, { days, before }), {
          doneMessage: c.saved(row.name, person.name),
        });
      }}
    >
      <p className="text-[18px] font-medium leading-[1.35] text-text">
        {row.name}
        <span className="ml-3 text-[15px] font-normal text-muted">
          {[c.takenSince(sinceRahat), row.left === null ? null : c.left(row.left)].filter(Boolean).join(" · ")}
        </span>
      </p>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <TextField
          id={`${idBase}-days`}
          label={c.days}
          hint={daysHint(c, row, usual, short)}
          inputMode="decimal"
          value={days}
          onChange={(e) => setDays(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          width={WIDTH.number}
        />
        <TextField
          id={`${idBase}-before`}
          label={c.before}
          inputMode="decimal"
          placeholder="0"
          value={before}
          onChange={(e) => setBefore(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          width={WIDTH.number}
        />
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? c.saving : c.save}
        </PrimaryButton>
      </div>
      <FormMessage error={action.error} done={action.done} />
    </form>
  );
}

