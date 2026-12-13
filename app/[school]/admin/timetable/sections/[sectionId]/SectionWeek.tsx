"use client";

/**
 * One Section's week in School set-up › Timetable (docs/timetable.md): the
 * periods down, Monday to Saturday across. Choosing a box opens it beside
 * the grid: the lessons set there, each with Change (teacher and room) and
 * Remove, and a form to add one (subject, teacher, room). The subject's
 * teacher from Who teaches what is chosen for the admin, who may pick anyone
 * else. Every change goes through app/actions/setup-lessons.ts, which the
 * database checks again; its refusals are shown on the field at fault.
 *
 * Keyboard and screen readers: each box is a button that says its day,
 * period and lessons; choosing one moves the focus to the box's heading
 * beside the grid, and the box stays marked as pressed. The box's "Saved." or
 * "… taken off." is said under its lessons, not in the lesson's own row: a
 * lesson already taught comes back from a change as a new lesson (another
 * row), and a removed one has no row left. After a change the focus returns
 * to the changed lesson's Edit, whichever row it is now.
 *
 * The week takes the whole screen (useWidePage, as the documents' editor
 * does): the side menu folds to its icons and School set-up's list steps
 * aside, so the box's panel sits beside the grid on a 1440-pixel laptop, not
 * under it (#846). A long subject or name wraps inside its box, never past its
 * edge; only a subject is broken at a hyphen where English allows, never a
 * person's name.
 */

import { useEffect, useId, useRef, useState } from "react";
import { addLesson, changeLesson, removeLesson } from "@/app/actions/setup-lessons";
import { useWidePage } from "@/components/app/wide-page";
import type { SetupResult } from "@/lib/school/setup-result";
import { clockInWords } from "@/lib/timetable/times";
import { slotKey } from "@/lib/timetable/week";
import { ADMIN_COPY } from "../../../copy";
import { ConfirmRemove, PrimaryButton, TextButton } from "../../../ui/buttons";
import { FormMessage, SelectField } from "../../../ui/fields";
import { useSetupAction } from "../../../ui/useSetupAction";
import { timetableCopy } from "../../copy";

export type GroupOption = { id: string; label: string; teacherIds: string[] };
export type LessonView = {
  id: string;
  periodId: string;
  weekday: number;
  groupId: string;
  groupLabel: string;
  staffId: string;
  staffName: string;
  roomId: string | null;
  roomName: string | null;
  /** "1 December 2026" for a lesson that starts after the day a change would. */
  from: string | null;
  /** A group shared with another Class, which only the admin changes: shown, never editable by the Timetable in Charge. */
  locked?: boolean;
};
type Period = { id: string; name: string; startsAt: string; endsAt: string };
type Named = { id: string; name: string };

const COMMON = ADMIN_COPY.common;
const copy = timetableCopy();
const S = copy.sectionWeek;
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.25] focus:outline-none";

export default function SectionWeek({
  school,
  sectionId,
  sectionLabel,
  teachingHref,
  noGroups,
  editable,
  periods,
  saturday,
  lessons,
  groups,
  teachers,
  rooms,
}: {
  school: string;
  sectionId: string;
  sectionLabel: string;
  /** Who teaches what, for the admin; null for the Timetable in Charge, who does not set it. */
  teachingHref: string | null;
  /** In the school's own word for Section. */
  noGroups: string;
  editable: boolean;
  periods: Period[];
  saturday: boolean;
  lessons: LessonView[];
  groups: GroupOption[];
  teachers: Named[];
  rooms: Named[];
}) {
  const [chosen, setChosen] = useState<{ periodId: string; weekday: number } | null>(null);
  /** The box's last confirmation, and the lesson whose Edit takes the focus back after a change. */
  const [said, setSaid] = useState<string | null>(null);
  const [focusLesson, setFocusLesson] = useState<string | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  useWidePage(true);
  const days = copy.week.days.slice(0, saturday ? 6 : 5);
  const slots = new Map<string, LessonView[]>();
  for (const l of lessons) {
    const key = slotKey(l.periodId, l.weekday);
    slots.set(key, [...(slots.get(key) ?? []), l]);
  }

  useEffect(() => {
    if (chosen) panelHeading.current?.focus();
  }, [chosen]);

  const what = (l: LessonView) => [l.groupLabel, l.staffName, l.roomName].filter(Boolean).join(", ");
  const period = chosen ? periods.find((p) => p.id === chosen.periodId) : undefined;
  const here = chosen ? (slots.get(slotKey(chosen.periodId, chosen.weekday)) ?? []) : [];

  return (
    <div className="mt-10 grid gap-x-10 gap-y-10 @min-[72rem]:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0 overflow-x-auto">
        <table aria-label={S.gridLabel(sectionLabel)} className="w-full table-fixed border-collapse text-[15px]">
          <thead>
            <tr>
              <th scope="col" className="w-[7rem] px-2 pb-2 text-left font-medium text-muted">
                {copy.week.period}
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className="px-2 pb-2 text-left font-medium text-text">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <th scope="row" className="px-2 py-2 text-left align-top font-normal">
                  <span className="block font-medium text-text">{p.name}</span>
                  <span className="block text-muted">{copy.periods.times(clockInWords(p.startsAt), clockInWords(p.endsAt))}</span>
                </th>
                {days.map((d, i) => {
                  const weekday = i + 1;
                  const inBox = slots.get(slotKey(p.id, weekday)) ?? [];
                  const pressed = chosen?.periodId === p.id && chosen.weekday === weekday;
                  return (
                    <td key={d} className="p-1 align-top">
                      <button
                        type="button"
                        aria-pressed={pressed}
                        aria-label={S.cellAria(d, p.name, inBox.length === 0 ? S.free : inBox.map(what).join("; "))}
                        onClick={() => {
                          setChosen({ periodId: p.id, weekday });
                          setSaid(null);
                          setFocusLesson(null);
                        }}
                        className={`flex min-h-[4.5rem] w-full flex-col items-start gap-1 rounded-md border px-1.5 py-1.5 text-left transition-colors cursor-pointer ${
                          pressed ? "border-primary bg-surface" : "border-border bg-bg hover:border-edge"
                        }`}
                      >
                        {inBox.length === 0 ? (
                          <span className="text-muted">{S.free}</span>
                        ) : (
                          inBox.map((l) => (
                            <span key={l.id} className="block max-w-full break-words leading-[1.35]">
                              <span className="block font-medium text-text hyphens-auto">{l.groupLabel}</span>
                              <span className="block text-muted">{l.staffName}</span>
                              {l.roomName ? <span className="block text-muted">{l.roomName}</span> : null}
                            </span>
                          ))
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <aside aria-live="polite" className="min-w-0">
        {!chosen || !period ? (
          <p className="text-[15px] text-muted">{S.chooseHint}</p>
        ) : (
          <div key={`${chosen.periodId}:${chosen.weekday}`}>
            <h2 ref={panelHeading} tabIndex={-1} className={H2}>
              {S.panelHeading(copy.week.days[chosen.weekday - 1]!, period.name)}
            </h2>
            {here.length === 0 ? (
              <p className="mt-3 text-[15px] text-muted">{S.nothingYet}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
                {here.map((l) => (
                  <li key={l.id} className="px-3 py-2">
                    <LessonRow
                      school={school}
                      lesson={l}
                      day={copy.week.days[chosen.weekday - 1]!}
                      period={period.name}
                      editable={editable && !l.locked}
                      teachers={teachers}
                      groupTeachers={groups.find((g) => g.id === l.groupId)?.teacherIds ?? []}
                      rooms={rooms}
                      focusEdit={focusLesson === l.id}
                      onFocused={() => setFocusLesson(null)}
                      say={setSaid}
                      onChanged={(id) => setFocusLesson(id)}
                      onRemoved={() => panelHeading.current?.focus()}
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2">
              <FormMessage done={said} />
            </div>
            {editable ? (
              groups.length === 0 ? (
                <p className="mt-6 text-[15px] text-muted">
                  {noGroups}
                  {teachingHref === null ? null : (
                    <>
                      {" "}
                      <a href={teachingHref} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                        {S.noGroupsLink}
                      </a>
                    </>
                  )}
                </p>
              ) : (
                <div className="mt-6">
                  <h3 className="text-[15px] font-medium text-text">{S.add}</h3>
                  <AddLessonForm
                    key={`${chosen.periodId}:${chosen.weekday}`}
                    idPrefix={`lesson-new-${chosen.periodId}-${chosen.weekday}`}
                    groups={groups}
                    teachers={teachers}
                    rooms={rooms}
                    onSubmit={(input) =>
                      addLesson(school, sectionId, { ...input, periodId: chosen.periodId, weekday: chosen.weekday })
                    }
                  />
                </div>
              )
            ) : null}
          </div>
        )}
      </aside>
    </div>
  );
}

function LessonRow({
  school,
  lesson,
  day,
  period,
  editable,
  teachers,
  groupTeachers,
  rooms,
  focusEdit,
  onFocused,
  say,
  onChanged,
  onRemoved,
}: {
  school: string;
  lesson: LessonView;
  day: string;
  period: string;
  editable: boolean;
  teachers: Named[];
  groupTeachers: string[];
  rooms: Named[];
  /** This lesson's Edit takes the focus back after a change, in this row or the new one. */
  focusEdit: boolean;
  onFocused: () => void;
  /** The box's confirmation, said under its lessons so it outlives this row. */
  say: (message: string | null) => void;
  /** The lesson as it stands after a change: this one, or the new one that starts today. */
  onChanged: (id: string) => void;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();

  useEffect(() => {
    if (editing) return;
    if (returnFocus || focusEdit) changeButton.current?.focus();
    if (returnFocus) setReturnFocus(false);
    if (focusEdit) onFocused();
  }, [editing, returnFocus, focusEdit, onFocused]);

  if (editing) {
    const close = () => {
      setEditing(false);
      setReturnFocus(true);
    };
    return (
      <ChangeLessonForm
        idPrefix={`lesson-${lesson.id}`}
        lesson={lesson}
        teachers={teachers}
        groupTeachers={groupTeachers}
        rooms={rooms}
        onSubmit={(input) => changeLesson(school, lesson.id, input)}
        onDone={(result) => {
          close();
          say(COMMON.saved);
          onChanged(result.id ?? lesson.id);
        }}
        onCancel={close}
      />
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="text-[15px] leading-[1.45]">
        <span className="block font-medium text-text">{lesson.groupLabel}</span>
        <span className="block text-muted">
          {[lesson.staffName, lesson.roomName, lesson.from ? copy.week.from(lesson.from) : null].filter(Boolean).join(" · ")}
        </span>
        {lesson.locked ? <span className="block text-muted">{copy.week.shared}</span> : null}
      </p>
      {editable ? (
        <div className="flex flex-wrap items-center gap-x-4">
          <TextButton
            ref={changeButton}
            type="button"
            aria-label={S.changeAria(lesson.groupLabel)}
            onClick={() => {
              say(null);
              setEditing(true);
            }}
          >
            {COMMON.edit}
          </TextButton>
          <ConfirmRemove
            label={COMMON.remove}
            ariaLabel={S.removeAria(lesson.groupLabel)}
            question={S.removeQuestion(lesson.groupLabel, day, period)}
            confirmLabel={COMMON.remove}
            pendingLabel={COMMON.removing}
            cancelLabel={COMMON.cancel}
            pending={remove.pending}
            error={remove.error}
            onConfirm={() => {
              say(null);
              remove.run(() => removeLesson(school, lesson.id), {
                onDone: () => {
                  say(S.removed(lesson.groupLabel));
                  onRemoved();
                },
              });
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The teachers, those who teach the subject in Who teaches what first. */
function TeacherOptions({ teachers, first }: { teachers: Named[]; first: string[] }) {
  const mine = teachers.filter((t) => first.includes(t.id));
  const rest = teachers.filter((t) => !first.includes(t.id));
  if (mine.length === 0) {
    return (
      <>
        {rest.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </>
    );
  }
  return (
    <>
      <optgroup label={S.fields.groupTeachers}>
        {mine.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </optgroup>
      <optgroup label={S.fields.otherTeachers}>
        {rest.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </optgroup>
    </>
  );
}

function RoomOptions({ rooms }: { rooms: Named[] }) {
  return (
    <>
      <option value="">{S.fields.noRoom}</option>
      {rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </>
  );
}

type Field = "subject" | "staff" | "room" | null;
const fieldOf = (result: SetupResult): Field =>
  !result.ok && (result.field === "subject" || result.field === "staff" || result.field === "room") ? result.field : null;

function AddLessonForm({
  idPrefix,
  groups,
  teachers,
  rooms,
  onSubmit,
}: {
  idPrefix: string;
  groups: GroupOption[];
  teachers: Named[];
  rooms: Named[];
  onSubmit: (input: { groupId: string; staffId: string; roomId: string | null }) => Promise<SetupResult>;
}) {
  const [groupId, setGroupId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [field, setField] = useState<Field>(null);
  const refs = { subject: useRef<HTMLSelectElement>(null), staff: useRef<HTMLSelectElement>(null), room: useRef<HTMLSelectElement>(null) };
  const action = useSetupAction();
  const formId = useId();
  const group = groups.find((g) => g.id === groupId);

  function chooseGroup(id: string) {
    setGroupId(id);
    // The subject's teacher from Who teaches what, unless one was chosen by hand.
    const next = groups.find((g) => g.id === id);
    if (next && next.teacherIds.length > 0 && (staffId === "" || group?.teacherIds.includes(staffId))) {
      const first = teachers.find((t) => next.teacherIds.includes(t.id));
      if (first) setStaffId(first.id);
    }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const chosen = group;
    setField(null);
    action.run(
      async () => {
        const result = await onSubmit({ groupId, staffId, roomId: roomId || null });
        const at = fieldOf(result);
        setField(at);
        if (at) refs[at].current?.focus();
        return result;
      },
      { doneMessage: chosen ? S.added(chosen.label) : COMMON.saved },
    );
  }

  return (
    <form noValidate onSubmit={submit} aria-describedby={formId} className="mt-3 flex flex-col gap-4">
      <SelectField
        ref={refs.subject}
        id={`${idPrefix}-group`}
        label={S.fields.group}
        value={groupId}
        onChange={(e) => chooseGroup(e.target.value)}
        disabled={action.pending}
        error={field === "subject" ? action.error : null}
        width="w-full"
      >
        <option value="">{S.fields.chooseGroup}</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.label}
          </option>
        ))}
      </SelectField>
      <SelectField
        ref={refs.staff}
        id={`${idPrefix}-teacher`}
        label={S.fields.teacher}
        value={staffId}
        onChange={(e) => setStaffId(e.target.value)}
        disabled={action.pending}
        error={field === "staff" ? action.error : null}
        width="w-full"
      >
        <option value="">{S.fields.chooseTeacher}</option>
        <TeacherOptions teachers={teachers} first={group?.teacherIds ?? []} />
      </SelectField>
      <SelectField
        ref={refs.room}
        id={`${idPrefix}-room`}
        label={S.fields.room}
        value={roomId}
        onChange={(e) => setRoomId(e.target.value)}
        disabled={action.pending}
        error={field === "room" ? action.error : null}
        width="w-full"
      >
        <RoomOptions rooms={rooms} />
      </SelectField>
      <div>
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? S.adding : S.submit}
        </PrimaryButton>
      </div>
      <FormMessage id={formId} error={field ? null : action.error} done={action.done} />
    </form>
  );
}

function ChangeLessonForm({
  idPrefix,
  lesson,
  teachers,
  groupTeachers,
  rooms,
  onSubmit,
  onDone,
  onCancel,
}: {
  idPrefix: string;
  lesson: LessonView;
  teachers: Named[];
  groupTeachers: string[];
  rooms: Named[];
  onSubmit: (input: { staffId: string; roomId: string | null }) => Promise<SetupResult>;
  onDone: (result: Extract<SetupResult, { ok: true }>) => void;
  onCancel: () => void;
}) {
  // A teacher who has since left still shows as chosen, so nothing changes by accident.
  const list = teachers.some((t) => t.id === lesson.staffId) ? teachers : [{ id: lesson.staffId, name: lesson.staffName }, ...teachers];
  const [staffId, setStaffId] = useState(lesson.staffId);
  const [roomId, setRoomId] = useState(lesson.roomId ?? "");
  const [field, setField] = useState<Field>(null);
  const staffRef = useRef<HTMLSelectElement>(null);
  const roomRef = useRef<HTMLSelectElement>(null);
  const action = useSetupAction();

  useEffect(() => {
    staffRef.current?.focus();
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setField(null);
    action.run(
      async () => {
        const result = await onSubmit({ staffId, roomId: roomId || null });
        const at = fieldOf(result);
        setField(at);
        if (at === "staff") staffRef.current?.focus();
        if (at === "room") roomRef.current?.focus();
        return result;
      },
      // "Saved." is said under the box's lessons (onDone), since this form closes.
      { onDone },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4 py-1">
      <p className="text-[15px] font-medium text-text">{lesson.groupLabel}</p>
      <SelectField
        ref={staffRef}
        id={`${idPrefix}-teacher`}
        label={S.fields.teacher}
        value={staffId}
        onChange={(e) => setStaffId(e.target.value)}
        disabled={action.pending}
        error={field === "staff" ? action.error : null}
        width="w-full"
      >
        <TeacherOptions teachers={list} first={groupTeachers} />
      </SelectField>
      <SelectField
        ref={roomRef}
        id={`${idPrefix}-room`}
        label={S.fields.room}
        value={roomId}
        onChange={(e) => setRoomId(e.target.value)}
        disabled={action.pending}
        error={field === "room" ? action.error : null}
        width="w-full"
      >
        <RoomOptions rooms={rooms} />
      </SelectField>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? COMMON.saving : COMMON.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {COMMON.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}
