"use client";

/**
 * The New meeting or class form, and the same form to change one (the My
 * calendar plan, pull request 3, drawn as the plan's mock-up "New meeting
 * or class"). Two panels side by side on a wide screen:
 *
 * WHAT AND WHEN: a name; the first day, start time and length (30, 45, 60
 * or 90 minutes, or typed); once, or every week on some days until a date
 * (the session's last day to begin with); the joining link, which Rahat
 * names as it is pasted ("A Google Meet link. Everyone invited sees 'Join
 * Meet'"), or a room for one held in person; and a note. When a
 * day falls when the school is closed, the form says so: a holiday does not
 * cancel a class by itself, and the organiser can cancel that one day later.
 *
 * WHO IS INVITED (the owner's answer (a) to question 1): colleagues by name,
 * staff groups (all staff, the teachers of a Class or of a subject), and
 * families exactly as a notice of the person's reaches them (the whole
 * school, Classes, Sections, teaching groups, one child found by name). As
 * the choice changes, Rahat counts who it reaches today
 * (GET /api/meetings/reach) and says so above the button ("Reaches 12
 * families"), which reads "Add & invite" once anyone is reached. A meeting being changed that invited what
 * can no longer be invited (a teaching group that has closed) says so above
 * the choices and leaves it out, so the rest still saves.
 *
 * Adding carries a request key made once, so a second press adds nothing
 * more. On success the calendar opens on the meeting's first day, by a full
 * page load (#252). A refused field is marked and receives the focus.
 */

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { X } from "lucide-react";
import { addMeeting, changeMeeting } from "@/app/actions/meetings";
import { addDays } from "@/lib/calendar/days";
import { isoWeekday, joinWords, lengthWords, linkService } from "@/lib/my-calendar/meetings";
import { MEETING_FORM_WORDS as F, MEETING_LENGTHS, MEETING_LIMITS, daysAfterMove, firstWeeklyDay, tidyLink, type InviteInput, type MeetingField } from "@/lib/my-calendar/meeting-form";
import { dayWithWeekday } from "@/lib/school/dates";
import type { Colleague, InviteGroup } from "../meeting-reads";
import { PrimaryButton } from "../../admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";

/** A meeting to fill the form in with: the one being changed. */
export type MeetingDraft = {
  id: string;
  title: string;
  startsOn: string;
  startsAt: string;
  minutes: number;
  weekdays: number[];
  untilOn: string | null;
  link: string;
  place: string;
  note: string;
  /** The invitations that can still be made today. */
  invites: { audience: string; targets: string[]; label: string }[];
  /** The words of those it had that can no longer be made: left out, and said above the choices. */
  gone: string[];
};

/** A closed day ahead, with its reason, for the form's note. */
export type ClosedDay = { day: string; why: string };

type Child = { id: string; label: string; place?: string | null; admissionNo?: string | null };
type Reach =
  | { state: "none" }
  | { state: "counting" }
  | { state: "counted"; families: number; colleagues: number; noSignIn: number }
  | { state: "failed"; error: string };

type Chosen = {
  colleagues: Colleague[];
  staff: boolean;
  staffClasses: string[];
  staffSubjects: string[];
  school: boolean;
  classes: string[];
  sections: string[];
  groups: string[];
  children: Child[];
};

const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.25]";
const PANEL = "min-w-0 rounded-md border border-border bg-surface p-5 sm:p-6";
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const LINK = `inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS}`;
const DAYS = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [7, "Sun"],
] as const;

/** The form's choices from a meeting's invitations, as the database keeps them. */
function chosenFrom(invites: MeetingDraft["invites"], colleagues: readonly Colleague[]): Chosen {
  const c: Chosen = { colleagues: [], staff: false, staffClasses: [], staffSubjects: [], school: false, classes: [], sections: [], groups: [], children: [] };
  for (const i of invites) {
    const t = i.targets;
    if (i.audience === "colleague" && t[0]) c.colleagues.push(colleagues.find((x) => x.id === t[0]) ?? { id: t[0], name: i.label });
    else if (i.audience === "staff") c.staff = true;
    else if (i.audience === "staff_classes") c.staffClasses.push(...t);
    else if (i.audience === "staff_subject" && t[0]) c.staffSubjects.push(t[0]);
    else if (i.audience === "school") c.school = true;
    else if (i.audience === "classes") c.classes.push(...t);
    else if (i.audience === "section" && t[0]) c.sections.push(t[0]);
    else if (i.audience === "group" && t[0]) c.groups.push(t[0]);
    else if (i.audience === "child" && t[0]) c.children.push({ id: t[0], label: i.label });
  }
  return c;
}

/** The invitations the choices make: a Class or a teacher's Class list is one invitation, every other choice its own. */
function invitesFrom(c: Chosen): InviteInput[] {
  const out: InviteInput[] = [];
  for (const x of c.colleagues) out.push({ audience: "colleague", targets: [x.id] });
  if (c.staff) out.push({ audience: "staff", targets: [] });
  if (c.staffClasses.length > 0) out.push({ audience: "staff_classes", targets: [...c.staffClasses].sort() });
  for (const id of c.staffSubjects) out.push({ audience: "staff_subject", targets: [id] });
  if (c.school) out.push({ audience: "school", targets: [] });
  if (c.classes.length > 0) out.push({ audience: "classes", targets: [...c.classes].sort() });
  for (const id of c.sections) out.push({ audience: "section", targets: [id] });
  for (const id of c.groups) out.push({ audience: "group", targets: [id] });
  for (const x of c.children) out.push({ audience: "child", targets: [x.id] });
  return out;
}

const fieldId = (f: MeetingField) => `meeting-${f}`;

export default function MeetingForm({
  school,
  schoolId,
  today,
  firstDay,
  sessionEnd,
  closed,
  groups,
  findsChild,
  colleagues,
  draft,
}: {
  school: string;
  schoolId: string;
  today: string;
  /** The first day to begin with: the day shown on the calendar, when that is today or later. */
  firstDay: string;
  /** The current session's last day, the weekly one's last day to begin with; null with no session. */
  sessionEnd: string | null;
  closed: ClosedDay[];
  groups: InviteGroup[];
  findsChild: boolean;
  colleagues: Colleague[];
  draft: MeetingDraft | null;
}) {
  const [pending, startTransition] = useTransition();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(draft?.title ?? "");
  const [startsOn, setStartsOn] = useState(draft?.startsOn ?? firstDay);
  const [startsAt, setStartsAt] = useState(draft?.startsAt ?? "");
  const startMinutes = draft?.minutes ?? 60;
  const [length, setLength] = useState<string>((MEETING_LENGTHS as readonly number[]).includes(startMinutes) ? String(startMinutes) : "other");
  const [typedMinutes, setTypedMinutes] = useState((MEETING_LENGTHS as readonly number[]).includes(startMinutes) ? "" : String(startMinutes));
  const [often, setOften] = useState<"once" | "weekly">(draft && draft.weekdays.length > 0 ? "weekly" : "once");
  const [weekdays, setWeekdays] = useState<number[]>(draft?.weekdays.length ? draft.weekdays : [isoWeekday(draft?.startsOn ?? firstDay)]);
  const defaultUntil = (from: string) => {
    const far = addDays(from, MEETING_LIMITS.untilDays);
    return sessionEnd && sessionEnd >= from && sessionEnd <= far ? sessionEnd : addDays(from, 90);
  };
  const [untilOn, setUntilOn] = useState(draft?.untilOn ?? defaultUntil(draft?.startsOn ?? firstDay));
  const [link, setLink] = useState(draft?.link ?? "");
  const [inPerson, setInPerson] = useState(Boolean(draft?.place));
  const [place, setPlace] = useState(draft?.place ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [chosen, setChosen] = useState<Chosen>(() => chosenFrom(draft?.invites ?? [], colleagues));
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<MeetingField | null>(null);

  const minutes = length === "other" ? typedMinutes : length;
  const invites = useMemo(() => invitesFrom(chosen), [chosen]);

  // How many the invitations reach today, asked a moment after the choice settles.
  const [reach, setReach] = useState<Reach>({ state: "none" });
  const reachKey = invites.length > 0 ? JSON.stringify(invites) : "";
  useEffect(() => {
    if (!reachKey) {
      setReach({ state: "none" });
      return;
    }
    const controller = new AbortController();
    setReach({ state: "counting" });
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/meetings/reach?school=${encodeURIComponent(schoolId)}&invites=${encodeURIComponent(reachKey)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const json = (await res.json()) as { ok: boolean; families?: number; colleagues?: number; noSignIn?: number; error?: string };
        if (json.ok) setReach({ state: "counted", families: json.families ?? 0, colleagues: json.colleagues ?? 0, noSignIn: json.noSignIn ?? 0 });
        else setReach({ state: "failed", error: json.error ?? F.reachFailed });
      } catch {
        if (!controller.signal.aborted) setReach({ state: "failed", error: F.reachFailed });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [reachKey, schoolId]);

  function change(next: (c: Chosen) => Chosen) {
    setChosen(next);
    if (field === "invites") {
      setField(null);
      setError(null);
    }
  }

  function chooseStart(day: string) {
    setStartsOn(day);
    // One not yet weekly takes the new day's; a new weekly one keeps the days ticked by hand, and a
    // tick that only followed the old first day moves with it (#656). A change keeps its days.
    if (often === "once" && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setWeekdays([isoWeekday(day)]);
      setUntilOn(defaultUntil(day));
    } else if (often === "weekly" && !draft) {
      setWeekdays(daysAfterMove(weekdays, startsOn, day));
    }
  }

  function submit() {
    const input = { title, startsOn, startsAt, minutes, often, weekdays, untilOn, link, place: inPerson ? place : "", note, invites };
    startTransition(async () => {
      const result = draft ? await changeMeeting(school, draft.id, draft.startsOn, input) : await addMeeting(school, requestKey, input);
      if (result.ok) {
        window.location.assign(`/${school}/calendar?on=${result.startsOn}`);
        return;
      }
      setError(result.error);
      setField(result.field ?? null);
      if (result.field) requestAnimationFrame(() => document.getElementById(fieldId(result.field!))?.focus());
    });
  }

  const errorFor = (f: MeetingField) => (field === f ? error : null);
  const tidied = tidyLink(link);
  const service = linkService(tidied);
  const closedNote = (() => {
    const shut = new Map(closed.map((c) => [c.day, c.why]));
    if (often === "once") {
      const why = shut.get(startsOn);
      return why ? F.closedOn(dayWithWeekday(startsOn) ?? startsOn, why) : null;
    }
    if (weekdays.length === 0 || !firstWeeklyDay(startsOn, weekdays, untilOn)) return null;
    let n = 0;
    for (let d = startsOn; d <= untilOn && d <= addDays(startsOn, MEETING_LIMITS.untilDays); d = addDays(d, 1)) {
      if (weekdays.includes(isoWeekday(d)) && shut.has(d)) n += 1;
    }
    if (n === 1) {
      const only = [...shut.keys()].find((d) => d >= startsOn && d <= untilOn && weekdays.includes(isoWeekday(d)));
      return only ? F.closedOn(dayWithWeekday(only) ?? only, shut.get(only)!) : null;
    }
    return n > 1 ? F.closedDays(n) : null;
  })();

  const group = (a: InviteGroup["audience"]) => groups.find((g) => g.audience === a) ?? null;
  const counted = reach.state === "counted" ? reach : null;

  return (
    <form
      noValidate
      className="mt-10 grid grid-cols-1 items-start gap-6 xl:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <section aria-labelledby="meeting-what" className={`${PANEL} space-y-6`}>
        <h2 id="meeting-what" className={H2}>
          {F.whatWhen}
        </h2>
        <TextField
          id={fieldId("title")}
          label={F.name}
          hint={F.nameHint}
          error={errorFor("title")}
          value={title}
          maxLength={MEETING_LIMITS.title}
          onChange={(e) => setTitle(e.target.value)}
          readOnly={pending}
          width={WIDTH.wide}
          autoComplete="off"
        />
        <div className="flex flex-wrap gap-x-8 gap-y-5">
          <TextField
            id={fieldId("startsOn")}
            type="date"
            label={often === "weekly" ? F.firstDay : F.day}
            error={errorFor("startsOn")}
            value={startsOn}
            min={draft && draft.startsOn < today ? draft.startsOn : today}
            onChange={(e) => chooseStart(e.target.value)}
            readOnly={pending}
            width={WIDTH.date}
            after={dayWithWeekday(startsOn)}
          />
          <TextField
            id={fieldId("startsAt")}
            type="time"
            label={F.starts}
            error={errorFor("startsAt")}
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            readOnly={pending}
            width={WIDTH.short}
          />
          <SelectField id={fieldId("minutes")} label={F.length} error={length === "other" ? null : errorFor("minutes")} value={length} onChange={(e) => setLength(e.target.value)} width={WIDTH.short}>
            {MEETING_LENGTHS.map((m) => (
              <option key={m} value={String(m)}>
                {lengthWords(m)}
              </option>
            ))}
            <option value="other">{F.lengthOther}</option>
          </SelectField>
          {length === "other" ? (
            <TextField
              id="meeting-minutes-typed"
              type="number"
              inputMode="numeric"
              label={F.lengthTyped}
              hint={F.lengthTypedHint}
              error={errorFor("minutes")}
              value={typedMinutes}
              min={MEETING_LIMITS.minMinutes}
              max={MEETING_LIMITS.maxMinutes}
              onChange={(e) => setTypedMinutes(e.target.value)}
              readOnly={pending}
              width={WIDTH.number}
            />
          ) : null}
        </div>

        <div className="space-y-3">
          <ChoiceGroup
            name="meeting-often"
            legend={F.often}
            options={[
              { value: "once", label: F.once },
              { value: "weekly", label: F.weekly },
            ]}
            value={often}
            onChange={(v) => setOften(v as "once" | "weekly")}
            readOnly={pending}
            layout="row"
          />
          {often === "weekly" ? (
            <div className="space-y-5 pl-1">
              <fieldset id={fieldId("weekdays")} tabIndex={-1} aria-invalid={errorFor("weekdays") ? true : undefined} className="min-w-0 focus:outline-none">
                <legend className="text-[15px] font-medium text-text">{F.daysLabel}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DAYS.map(([n, name]) => {
                    const on = weekdays.includes(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={on}
                        onClick={() => !pending && setWeekdays((all) => (on ? all.filter((d) => d !== n) : [...all, n].sort((a, b) => a - b)))}
                        className={`min-h-[44px] min-w-[52px] cursor-pointer rounded-md border px-3 text-[15px] font-medium ${on ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"} ${FOCUS}`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
                {errorFor("weekdays") ? <p className="mt-2 text-[15px] text-primary-hover">{errorFor("weekdays")}</p> : null}
              </fieldset>
              <TextField
                id={fieldId("untilOn")}
                type="date"
                label={F.until}
                hint={F.untilHint(sessionEnd ? dayWithWeekday(sessionEnd) : null)}
                error={errorFor("untilOn")}
                value={untilOn}
                min={startsOn}
                max={addDays(startsOn, MEETING_LIMITS.untilDays)}
                onChange={(e) => setUntilOn(e.target.value)}
                readOnly={pending}
                width={WIDTH.date}
                after={dayWithWeekday(untilOn)}
              />
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <TextField
            id={fieldId("link")}
            type="url"
            label={F.link}
            optional={inPerson ? F.optional : undefined}
            hint={F.linkHint}
            error={errorFor("link")}
            value={link}
            maxLength={MEETING_LIMITS.link}
            onChange={(e) => setLink(e.target.value)}
            readOnly={pending}
            width={WIDTH.wide}
            autoComplete="off"
            after={tidied ? (service ? F.linkService(service, joinWords(tidied)) : F.linkOther) : null}
          />
          {inPerson ? (
            <TextField
              id={fieldId("place")}
              label={F.place}
              hint={F.placeHint}
              error={errorFor("place")}
              value={place}
              maxLength={MEETING_LIMITS.place}
              onChange={(e) => setPlace(e.target.value)}
              readOnly={pending}
              width={WIDTH.name}
              autoComplete="off"
            />
          ) : (
            <button type="button" onClick={() => setInPerson(true)} className={`${LINK} cursor-pointer`}>
              {F.inPerson}
            </button>
          )}
        </div>

        <TextAreaField
          id={fieldId("note")}
          label={
            <>
              {F.note}
              <span className="ml-2 text-[15px] font-normal text-muted">{F.optional}</span>
            </>
          }
          error={errorFor("note")}
          value={note}
          maxLength={MEETING_LIMITS.note}
          onChange={(e) => setNote(e.target.value)}
          readOnly={pending}
          rows={3}
        />

        {closedNote ? <p className="max-w-[44rem] rounded-md border border-border bg-bg px-4 py-3 text-[15px] leading-[1.5] text-text">{closedNote}</p> : null}
      </section>

      <section aria-labelledby="meeting-who" className={`${PANEL} space-y-6`}>
        <h2 id="meeting-who" className={H2}>
          {F.who}
        </h2>
        <div id={fieldId("invites")} tabIndex={-1} className="space-y-6 focus:outline-none">
          {draft && draft.gone.length > 0 ? (
            <p className="max-w-[60ch] rounded-md border border-border bg-bg px-4 py-3 text-[15px] leading-[1.5] text-text">{F.gone(draft.gone)}</p>
          ) : null}
          <ColleagueFinder
            colleagues={colleagues}
            chosen={chosen.colleagues}
            onChange={(list) => change((c) => ({ ...c, colleagues: list }))}
            readOnly={pending}
          />
          <Ticks
            legend={F.staffGroups}
            boxes={[
              ...(group("staff") ? [{ id: "staff", label: F.allStaff, on: chosen.staff }] : []),
            ]}
            onToggle={(_, on) => change((c) => ({ ...c, staff: on }))}
            readOnly={pending}
          />
          <Picks legend={F.staffClasses} group={group("staff_classes")} chosen={chosen.staffClasses} onChange={(ids) => change((c) => ({ ...c, staffClasses: ids }))} readOnly={pending} />
          <Picks legend={F.staffSubject} group={group("staff_subject")} chosen={chosen.staffSubjects} onChange={(ids) => change((c) => ({ ...c, staffSubjects: ids }))} readOnly={pending} />

          {group("school") || group("classes") || group("section") || group("group") || findsChild ? (
            <div className="space-y-4 border-t border-border pt-5">
              <h3 className="text-[18px] font-medium text-text">{F.families}</h3>
              <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{F.familiesNote}</p>
              {group("school") ? (
                <Ticks legend={F.wholeSchool} legendHidden boxes={[{ id: "school", label: F.wholeSchool, on: chosen.school }]} onToggle={(_, on) => change((c) => ({ ...c, school: on }))} readOnly={pending} />
              ) : null}
              <Picks legend={F.classes} group={group("classes")} chosen={chosen.classes} onChange={(ids) => change((c) => ({ ...c, classes: ids }))} readOnly={pending} />
              <Picks legend={F.sections} group={group("section")} chosen={chosen.sections} onChange={(ids) => change((c) => ({ ...c, sections: ids }))} readOnly={pending} />
              <Picks legend={F.groups} group={group("group")} chosen={chosen.groups} onChange={(ids) => change((c) => ({ ...c, groups: ids }))} readOnly={pending} />
              {findsChild ? (
                <ChildFinder schoolId={schoolId} chosen={chosen.children} onChange={(list) => change((c) => ({ ...c, children: list }))} readOnly={pending} />
              ) : null}
            </div>
          ) : null}
          {errorFor("invites") ? <p className="text-[15px] text-primary-hover">{errorFor("invites")}</p> : null}
        </div>

        <div aria-live="polite" className="rounded-md border border-border bg-bg px-4 py-3 text-[18px] leading-[1.55]">
          {reach.state === "none" ? <p className="text-muted">{F.reachNobody}</p> : null}
          {reach.state === "counting" ? <p className="text-muted">{F.reachChecking}</p> : null}
          {counted ? (
            <>
              <p className="font-medium text-text">{F.reaches(counted.families, counted.colleagues)}</p>
              {counted.noSignIn > 0 ? <p className="text-[15px] text-muted">{F.offRahat(counted.noSignIn)}</p> : null}
            </>
          ) : null}
          {reach.state === "failed" ? <p className="text-[15px] text-muted">{reach.error}</p> : null}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? (draft ? F.saving : F.adding) : draft ? F.save : F.add(counted?.families ?? 0, counted?.colleagues ?? 0)}
            </PrimaryButton>
            <Link href={`/${school}/calendar?on=${firstDay >= today ? firstDay : today}`} className={LINK}>
              {F.cancel}
            </Link>
          </div>
          <FormMessage error={field ? null : error} />
        </div>
      </section>
    </form>
  );
}

/** Tick boxes, each its own choice. */
function Ticks({
  legend,
  legendHidden = false,
  boxes,
  onToggle,
  readOnly,
}: {
  legend: string;
  legendHidden?: boolean;
  boxes: { id: string; label: string; on: boolean }[];
  onToggle: (id: string, on: boolean) => void;
  readOnly: boolean;
}) {
  if (boxes.length === 0) return null;
  return (
    <fieldset className="min-w-0">
      <legend className={legendHidden ? "sr-only" : "text-[15px] font-medium text-text"}>{legend}</legend>
      <div className={`${legendHidden ? "" : "mt-2"} grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3`}>
        {boxes.map((b) => (
          <Tile key={b.id} label={b.label} on={b.on} onChange={(on) => !readOnly && onToggle(b.id, on)} />
        ))}
      </div>
    </fieldset>
  );
}

function Tile({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label
      className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[15px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
        on ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
      }`}
    >
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-primary" />
      <span className="min-w-0">{label}</span>
    </label>
  );
}

/** A group's choices as tick boxes; a long list starts folded unless something in it is ticked. */
function Picks({
  legend,
  group,
  chosen,
  onChange,
  readOnly,
}: {
  legend: string;
  group: InviteGroup | null;
  chosen: string[];
  onChange: (ids: string[]) => void;
  readOnly: boolean;
}) {
  if (!group || group.options.length === 0) return null;
  const toggle = (id: string, on: boolean) => {
    if (!readOnly) onChange(on ? [...chosen, id] : chosen.filter((c) => c !== id));
  };
  const tiles = (
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 2xl:grid-cols-4">
      {group.options.map((o) => (
        <Tile key={o.id} label={o.label} on={chosen.includes(o.id)} onChange={(on) => toggle(o.id, on)} />
      ))}
    </div>
  );
  if (group.options.length <= 8) {
    return (
      <fieldset className="min-w-0">
        <legend className="text-[15px] font-medium text-text">{legend}</legend>
        {tiles}
      </fieldset>
    );
  }
  const n = group.options.filter((o) => chosen.includes(o.id)).length;
  return (
    <details open={n > 0} className="group min-w-0">
      <summary className={`flex min-h-[44px] cursor-pointer items-center gap-2 text-[15px] font-medium text-text ${FOCUS}`}>
        {legend}
        {n > 0 ? <span className="font-normal text-muted">· {F.shownOf(n, group.options.length)}</span> : null}
      </summary>
      <fieldset className="min-w-0">
        <legend className="sr-only">{legend}</legend>
        {tiles}
      </fieldset>
    </details>
  );
}

/** Colleagues chosen by name from the school's staff who sign in to Rahat. */
function ColleagueFinder({ colleagues, chosen, onChange, readOnly }: { colleagues: Colleague[]; chosen: Colleague[]; onChange: (list: Colleague[]) => void; readOnly: boolean }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const found = query.length >= 1 ? colleagues.filter((c) => c.name.toLowerCase().includes(query) && !chosen.some((x) => x.id === c.id)).slice(0, 8) : [];
  return (
    <div className="space-y-3">
      <TextField
        id="meeting-colleague"
        type="search"
        label={F.colleagues}
        hint={F.findColleagueHint}
        placeholder={F.findColleague}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        readOnly={readOnly}
        width={WIDTH.wide}
        autoComplete="off"
      />
      {query.length >= 1 ? (
        found.length === 0 ? (
          <p className="text-[15px] text-muted">{F.noColleague}</p>
        ) : (
          <ul className="max-w-[36rem] divide-y divide-border rounded-md border border-border bg-bg">
            {found.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (readOnly) return;
                    onChange([...chosen, c]);
                    setQ("");
                  }}
                  className="flex min-h-[44px] w-full items-center px-4 py-2 text-left text-[18px] text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
                >
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
      <Chips items={chosen.map((c) => ({ id: c.id, label: c.name }))} onRemove={(id) => !readOnly && onChange(chosen.filter((c) => c.id !== id))} />
    </div>
  );
}

function Chips({ items, onRemove }: { items: { id: string; label: string }[]; onRemove: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((i) => (
        <li key={i.id} className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-edge bg-primary-tint pl-3 pr-1 text-[15px] text-text">
          {i.label}
          <button type="button" aria-label={F.remove(i.label)} onClick={() => onRemove(i.id)} className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-md hover:bg-text/[0.08] ${FOCUS}`}>
            <X aria-hidden="true" className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Children found by name or admission number among those within the person's reach (GET /api/notices/children). */
function ChildFinder({ schoolId, chosen, onChange, readOnly }: { schoolId: string; chosen: Child[]; onChange: (list: Child[]) => void; readOnly: boolean }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; children: Child[]; more: boolean } | { q: string; failed: string } | null>(null);
  const query = q.trim();

  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/notices/children?school=${encodeURIComponent(schoolId)}&q=${encodeURIComponent(query)}`, { signal: controller.signal, cache: "no-store" });
        const json = (await res.json()) as { ok: boolean; children?: { id: string; name: string; admissionNo?: string | null; place?: string | null }[]; more?: boolean; error?: string };
        if (json.ok) setFound({ q: query, children: (json.children ?? []).map((c) => ({ id: c.id, label: c.name, admissionNo: c.admissionNo, place: c.place })), more: Boolean(json.more) });
        else setFound({ q: query, failed: json.error ?? F.errors.tryAgain });
      } catch {
        if (!controller.signal.aborted) setFound({ q: query, failed: F.errors.tryAgain });
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, schoolId]);

  const results = found && found.q === query && query.length >= 2 ? found : null;
  return (
    <div className="space-y-3">
      <TextField id="meeting-child" type="search" label={F.oneChild} hint={F.findChildHint} placeholder={F.findChild} value={q} onChange={(e) => setQ(e.target.value)} readOnly={readOnly} width={WIDTH.wide} autoComplete="off" />
      <div aria-live="polite">
        {results && "failed" in results ? <p className="text-[15px] text-muted">{results.failed}</p> : null}
        {results && "children" in results ? (
          results.children.length === 0 ? (
            <p className="text-[15px] text-muted">{F.findNone}</p>
          ) : (
            <>
              <ul className="max-w-[36rem] divide-y divide-border rounded-md border border-border bg-bg">
                {results.children
                  .filter((c) => !chosen.some((x) => x.id === c.id))
                  .map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (readOnly) return;
                          onChange([...chosen, c]);
                          setQ("");
                        }}
                        className="flex min-h-[44px] w-full flex-wrap items-baseline justify-between gap-x-4 px-4 py-2.5 text-left hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
                      >
                        <span className="text-[18px] text-text">{c.label}</span>
                        <span className="text-[15px] text-muted">{[c.place, c.admissionNo].filter(Boolean).join(" · ")}</span>
                      </button>
                    </li>
                  ))}
              </ul>
              {results.more ? <p className="mt-2 text-[15px] text-muted">{F.findMore}</p> : null}
            </>
          )
        ) : null}
      </div>
      <Chips items={chosen.map((c) => ({ id: c.id, label: c.label }))} onRemove={(id) => !readOnly && onChange(chosen.filter((c) => c.id !== id))} />
    </div>
  );
}
