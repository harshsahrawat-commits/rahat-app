"use client";

/**
 * Class teachers (docs/school-architecture.md, part 7): for each Section of
 * the session shown, who is its Class teacher and since when, "Assign" for a
 * Section without one, "Replace" (from a date) for one that has one, since a
 * Section has one Class teacher at a time (the owner, 3 October 2026; no
 * co-class teacher, #198), and "Ends on" for a current one. A Class teacher
 * holds the Section through their last day, so one whose end date is today
 * or still ahead is current, "until" that day (#400). That one can still be
 * ended earlier or replaced from a day before it, which moves their last day
 * to the day before: a school's own files can end every Class teacher on the
 * session's last day (#647). Replace starts at the day after that last day,
 * when it is the only one set. Earlier holders stay on record under
 * "Earlier". Every change goes through
 * app/actions/setup-responsibilities.ts, which the database checks again.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening Assign focuses
 * its first field and closing it returns to Assign; each outcome is also said
 * in the section's status line.
 */

import { useEffect, useId, useRef, useState } from "react";
import { assignResponsibility, endResponsibility, replaceClassTeacher } from "@/app/actions/setup-responsibilities";
import { addDays } from "@/lib/attendance/register";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import type { SectionWithLabel, StaffOption } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import { PrimaryButton, TextButton } from "../ui/buttons";
import EndOnForm from "../ui/EndOnForm";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import Parts from "../ui/Parts";
import { useSetupAction } from "../ui/useSetupAction";
import { staffCopy, type StaffCopy } from "./copy";

/** One responsibility as the Staff page shows it. */
export type ResponsibilityView = {
  id: string;
  staffId: string;
  staffName: string;
  code: string;
  codeLabel: string;
  sectionId: string | null;
  sectionLabel: string | null;
  classLevelId: string | null;
  className: string | null;
  subjectId: string | null;
  subjectName: string | null;
  /** The house, club or team it is for: "Chess Club". */
  studentGroupName: string | null;
  from: string;
  to: string | null;
};

/** Each part has a page of its own under Staff (Harsh, 13 December 2026), so its heading is the page's. */
const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight focus:outline-none";
const H3 = "font-heading font-semibold text-[18px] leading-[1.3] text-text";

export default function ClassTeachersManager({
  school,
  terms,
  session,
  sections,
  staff,
  assignments,
  today,
}: {
  school: string;
  terms: Terms;
  session: { id: string; name: string };
  sections: readonly SectionWithLabel[];
  /** Everyone who can be a Class teacher, by name. */
  staff: readonly StaffOption[];
  /** Class teacher rows for these Sections, newest first. */
  assignments: readonly ResponsibilityView[];
  /** Today in India, read on the server, so the page and the browser split the rows alike. */
  today: string;
}) {
  const copy = staffCopy(terms);
  const words = copy.classTeachers;
  const [announce, setAnnounce] = useState<string | null>(null);

  return (
    <section aria-labelledby="class-teachers" className="min-w-0">
      <h1 id="class-teachers" className={H1}>
        {words.heading}
      </h1>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>
      <div className="mt-4">
        <FormMessage done={announce} />
      </div>
      {sections.length === 0 ? (
        <p className="mt-3 text-[15px] leading-[1.55] text-muted">{words.noSections(session.name)}</p>
      ) : (
        <ul aria-label={words.listLabel(session.name)} className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
          {sections.map((s) => (
            <li key={s.id} className="px-4 py-3 sm:px-5 md:grid md:grid-cols-[minmax(8rem,12rem)_minmax(0,1fr)] md:gap-6">
              <h3 className={`${H3} md:py-2`}>{s.label}</h3>
              <SectionTeachers
                school={school}
                copy={copy}
                section={s}
                staff={staff}
                open={assignments.filter((a) => a.sectionId === s.id && (a.to === null || a.to >= today))}
                earlier={assignments.filter((a) => a.sectionId === s.id && a.to !== null && a.to < today)}
                today={today}
                onSaid={setAnnounce}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SectionTeachers({
  school,
  copy,
  section,
  staff,
  open,
  earlier,
  today,
  onSaid,
}: {
  school: string;
  copy: StaffCopy;
  section: SectionWithLabel;
  staff: readonly StaffOption[];
  open: ResponsibilityView[];
  earlier: ResponsibilityView[];
  today: string;
  onSaid: (message: string) => void;
}) {
  const words = copy.classTeachers;
  // Replace hands over from the Class teacher it has today or later, one with
  // a last day still ahead too (#647): from a day before that last day, theirs
  // moves to the day before; from a later day, the new one simply starts.
  // With only a last day set, the form starts at the day after it.
  const replacing = open.length > 0;
  const lastDays = open.map((a) => a.to).filter((to): to is string => to !== null).sort();
  const firstFree = lastDays.length > 0 ? addDays(lastDays[lastDays.length - 1]!, 1) : today;
  const [assigning, setAssigning] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!assigning && returnFocus) {
      opener.current?.focus();
      setReturnFocus(false);
    }
  }, [assigning, returnFocus]);

  function closeForm() {
    setAssigning(false);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0 pt-1 md:pt-0">
      {open.length === 0 ? (
        <p className="py-2 text-[15px] text-muted">{words.none}</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {open.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <p className="text-[15px] text-text">
                <Parts
                  parts={[
                    a.staffName,
                    a.codeLabel,
                    a.to === null
                      ? words.since(dayInWords(a.from) ?? a.from)
                      : words.until(dayInWords(a.from) ?? a.from, dayInWords(a.to) ?? a.to),
                  ]}
                />
              </p>
              <EndOnForm
                label={words.end}
                ariaLabel={words.endAria(a.staffName, section.label)}
                dateLabel={words.fields.endsOn}
                confirmLabel={words.endConfirm}
                pendingLabel={words.ending}
                cancelLabel={ADMIN_COPY.common.cancel}
                min={a.from}
                onEnd={(on) => endResponsibility(school, a.id, on)}
                onDone={(on) => onSaid((on < todayInIndia() ? words.ended : words.ends)(a.staffName, dayInWords(on) ?? on))}
              />
            </li>
          ))}
        </ul>
      )}
      {assigning ? (
        <div className="mt-2 pb-2">
          <h4 className="sr-only">{replacing ? words.replaceHeading(section.label) : words.assignHeading(section.label)}</h4>
          <AssignClassTeacherForm
            school={school}
            copy={copy}
            section={section}
            staff={staff}
            replacing={replacing}
            firstDay={open.some((a) => a.to === null) || firstFree < today ? today : firstFree}
            onDone={(message) => {
              closeForm();
              onSaid(message);
            }}
            onCancel={closeForm}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4">
          {staff.length === 0 ? (
            <p className="py-2 text-[15px] text-muted">{words.noStaff}</p>
          ) : (
            <TextButton
              ref={opener}
              type="button"
              aria-label={replacing ? words.replaceAria(section.label) : words.assignAria(section.label)}
              onClick={() => setAssigning(true)}
            >
              {replacing ? words.replace : words.assign}
            </TextButton>
          )}
        </div>
      )}
      {earlier.length > 0 ? (
        <details className="mt-1 pb-2">
          <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
            {words.earlier(earlier.length)}
          </summary>
          <ul className="mt-1 text-[15px] text-muted">
            {earlier.map((a) => (
              <li key={a.id} className="py-0.5">
                <Parts parts={[a.staffName, a.codeLabel, words.between(dayInWords(a.from) ?? a.from, dayInWords(a.to!) ?? a.to!)]} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

type Field = Extract<SetupField, "staff" | "from">;
const FIELDS: readonly SetupField[] = ["staff", "from"];

function AssignClassTeacherForm({
  school,
  copy,
  section,
  staff,
  replacing,
  firstDay,
  onDone,
  onCancel,
}: {
  school: string;
  copy: StaffCopy;
  section: SectionWithLabel;
  staff: readonly StaffOption[];
  /** The Section has a Class teacher: the new one replaces them from the date. */
  replacing: boolean;
  /** The date the form starts at: today, or the day after the current Class teacher's last day. */
  firstDay: string;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const words = copy.classTeachers;
  const [staffId, setStaffId] = useState(staff[0]?.id ?? "");
  const [from, setFrom] = useState(firstDay);
  const [field, setField] = useState<Field | null>(null);
  const staffRef = useRef<HTMLSelectElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    staffRef.current?.focus();
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const person = staff.find((s) => s.id === staffId);
    setField(null);
    action.run(
      async () => {
        const result = replacing
          ? await replaceClassTeacher(school, { staffId, sectionId: section.id, from })
          : await assignResponsibility(school, { staffId, code: "class_teacher", sectionId: section.id, from });
        if (!result.ok && result.field && FIELDS.includes(result.field)) {
          const at = result.field as Field;
          setField(at);
          const refs = { staff: staffRef, from: fromRef } as const;
          setTimeout(() => refs[at].current?.focus(), 0);
        }
        return result;
      },
      {
        onDone: () =>
          onDone(
            replacing
              ? words.replaced(person?.name ?? "", section.label, dayInWords(from) ?? from)
              : words.assigned(person?.name ?? "", words.kinds.class_teacher ?? "Class teacher", section.label),
          ),
      },
    );
  }

  const errorFor = (at: Field) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <SelectField
          ref={staffRef}
          id={`${idBase}-staff`}
          label={words.fields.staff}
          value={staffId}
          onChange={(e) => {
            if (!action.pending) setStaffId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("staff")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[14rem]"
        >
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <TextField
          ref={fromRef}
          id={`${idBase}-from`}
          type="date"
          label={words.fields.from}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          readOnly={action.pending}
          error={errorFor("from")}
          after={dayWithWeekday(from)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? (replacing ? words.replacing : words.assigning) : replacing ? words.replace : words.assign}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}
