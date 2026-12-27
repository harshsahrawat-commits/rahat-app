"use client";

/**
 * One member of staff's page (#225): their details (the same row as on the
 * Staff list: edit, sign out of every device, remove), what they teach, the
 * Section they are Class teacher of, their other responsibilities, and
 * abilities given to them or taken away (#64).
 *
 * Every change goes through the action the rest of School set-up uses:
 * assignTeacher and endAssignment (as Who teaches what), assignResponsibility,
 * endResponsibility (as the Class teachers and responsibilities lists),
 * recordAbility and endAbility. Each re-checks the admin and writes through
 * the admin's own session, and the actions revalidate the school's pages, so
 * the lists and this page show the change at once. Nothing is deleted: an
 * assignment ends on a date and moves under "Earlier".
 */

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { recordAbility, endAbility, type AbilityScope } from "@/app/actions/setup-abilities";
import { assignResponsibility, endResponsibility } from "@/app/actions/setup-responsibilities";
import { assignTeacher, endAssignment } from "@/app/actions/setup-teaching";
import { isWholeSchoolOnly } from "@/lib/permissions/catalogue";
import { isBusKind } from "@/lib/school/bus-kinds";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { StandItem } from "@/lib/school/leaving-stands";
import { isBuiltInResponsibility } from "@/lib/school/responsibilities";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { todayInIndia } from "../../subjects/logic";
import { PrimaryButton } from "../../ui/buttons";
import CheckChip from "../../ui/CheckChip";
import EndOnForm from "../../ui/EndOnForm";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import type { DutyOption } from "../options";
import { staffCopy, type StaffCopy } from "../copy";
import type { RolesContext } from "../roles-read";
import { StaffRow, type DesignationOption, type KindOption, type NoticeRule, type StaffView } from "../StaffManager";
import { stillHolds } from "../holds";
import type { DutyItem, TeachingItem } from "../work-read";
import FilesReceiver from "./FilesReceiver";
import type { FilesReceiverView } from "./leaving-read";
import WorkingFiles from "./WorkingFiles";
import { WORKING_FILES_WORDS, type WorkingFilesView } from "@/lib/leaving/working-files";
import LeavingStands from "./LeavingStands";
import { staffListAfterRemoval } from "../left";

export type AbilityView = {
  id: string;
  what: string;
  given: boolean;
  where: string;
  from: string;
  to: string | null;
  /** Said in place of its two days when it would only begin after its Section's year is over (#1741). */
  ended: string | null;
  /** Why it does nothing today, when their place in the Office outweighs it. */
  note?: string;
};

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const SECTION = "min-w-0 border-t border-border pt-8";

/** Still held today: its last day not yet past and, for teaching, its group not closed (#400). */
const isOpen = (item: { to: string | null; closedOn?: string | null }) => stillHolds(item);
const day = (iso: string) => dayInWords(iso) ?? iso;
/** "from 1 June 2026", or "from 1 June 2026 until 31 October 2026" once a last day is set (#400). */
const since = (words: StaffCopy["person"], item: { from: string; to: string | null }) =>
  item.to === null ? words.from(day(item.from)) : words.until(day(item.from), day(item.to));
/**
 * "Ends on …" for a last day today or still ahead, "Ended on …" for one past,
 * as the Staff page's Class teachers say it (#400). A row with a later last day
 * keeps its "Ends on", so the admin can still end it early (#647).
 */
const saidEnded = (words: StaffCopy["person"], on: string) => words.endedOn(day(on), on >= todayInIndia());

export default function PersonManager({
  school,
  terms,
  person,
  noticeRule,
  kinds,
  designations,
  kindKey,
  teaching,
  duties,
  dutyOptions,
  roles,
  abilities,
  abilityChoices,
  abilitiesOpen,
  abilitiesNote,
  stands,
  files,
  workingFiles,
}: {
  school: string;
  terms: Terms;
  person: StaffView;
  /** The school's notice period for staff, and today, for the short-notice words. */
  noticeRule: NoticeRule;
  kinds: KindOption[];
  designations: DesignationOption[];
  /** The built-in key of the person's kind ("teacher"), or null for a school's own kind. */
  kindKey: string | null;
  teaching: TeachingItem[];
  duties: DutyItem[];
  dutyOptions: DutyOption[];
  roles: RolesContext;
  abilities: AbilityView[];
  abilityChoices: { code: string; sentence: string }[];
  abilitiesOpen: boolean;
  /** What their kind of account stopped giving them when their place in the Office ended; null when it gives all it says. */
  abilitiesNote: string | null;
  /** What stands on them after their last day (C3); empty with no last day. */
  stands: StandItem[];
  /** Who receives their working files (L7a); null with no last day or no sign-in. */
  files: FilesReceiverView | null;
  /** Where Rahat sends each of their working files (F-068, L17c); null with no last day or no sign-in. */
  workingFiles: WorkingFilesView | null;
}) {
  const copy = staffCopy(terms);
  const router = useRouter();
  const [announce, setAnnounce] = useState<string | null>(null);
  const classTeacher = duties.filter((d) => isBuiltInResponsibility(d.code));
  const others = duties.filter((d) => !isBuiltInResponsibility(d.code));

  return (
    <div className="mt-6 flex flex-col gap-10">
      <FormMessage done={announce} />
      <section aria-label={copy.person.details} className="min-w-0 rounded-md border border-border bg-surface px-4 py-3 sm:px-5">
        <StaffRow
          school={school}
          person={person}
          copy={copy}
          kinds={kinds}
          designations={designations}
          noticeRule={noticeRule}
          linked={false}
          onLeft={(_message, note) => router.push(staffListAfterRemoval(school, note))}
          onSaid={setAnnounce}
        />
      </section>
      {person.leftOn ? <LeavingStands name={person.name} leftOn={person.leftOn} today={todayInIndia()} items={stands} /> : null}
      {person.leftOn && files ? <FilesReceiver school={school} staffId={person.id} view={files} /> : null}
      {person.leftOn && workingFiles ? (
        <WorkingFiles
          school={school}
          staffId={person.id}
          view={workingFiles}
          intro={workingFiles.passed ? WORKING_FILES_WORDS.introAfter : WORKING_FILES_WORDS.introAdmin}
        />
      ) : null}

      <div className="flex flex-col gap-10 @min-[44rem]:grid @min-[44rem]:grid-cols-2 @min-[44rem]:gap-x-16 @min-[44rem]:gap-y-10">
        <TeachingPart school={school} copy={copy} person={person} teaching={teaching} roles={roles} onSaid={setAnnounce} />
        <ClassTeacherPart school={school} copy={copy} person={person} held={classTeacher} roles={roles} onSaid={setAnnounce} />
        <DutiesPart
          school={school}
          copy={copy}
          person={person}
          held={others}
          options={dutyOptions}
          kindKey={kindKey}
          roles={roles}
          onSaid={setAnnounce}
        />
        <AbilitiesPart
          school={school}
          copy={copy}
          person={person}
          abilities={abilities}
          choices={abilityChoices}
          open={abilitiesOpen}
          note={abilitiesNote}
          ownBus={isBusKind(kinds.find((k) => k.id === person.kindId)?.builtInKey)}
          roles={roles}
          onSaid={setAnnounce}
        />
      </div>
    </div>
  );
}

// ─── teaching ────────────────────────────────────────────────────────────────

function TeachingPart({
  school,
  copy,
  person,
  teaching,
  roles,
  onSaid,
}: {
  school: string;
  copy: StaffCopy;
  person: StaffView;
  teaching: TeachingItem[];
  roles: RolesContext;
  onSaid: (message: string) => void;
}) {
  const words = copy.person;
  const open = teaching.filter(isOpen);
  const earlier = teaching.filter((t) => !isOpen(t));
  const what = (t: TeachingItem) => `${t.groupName ? `${t.subject} (${t.groupName})` : t.subject}, ${t.sections}`;
  return (
    <section aria-labelledby="person-teaching" className={SECTION}>
      <h2 id="person-teaching" className={H2} tabIndex={-1}>
        {words.teaching}
      </h2>
      {open.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">{words.teachingNone}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
          {open.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-5">
              <p className="text-[15px] text-text">
                {what(t)} <span className="text-muted">· {since(words, t)}</span>
              </p>
              <EndOnForm
                label={words.endsOn}
                ariaLabel={words.endTeachingAria(what(t))}
                dateLabel={words.endsOn}
                confirmLabel={words.endIt}
                pendingLabel={words.ending}
                cancelLabel={ADMIN_COPY.common.cancel}
                min={t.from}
                onEnd={(on) => endAssignment(school, t.id, on)}
                onDone={(on) => onSaid(saidEnded(words, on))}
              />
            </li>
          ))}
        </ul>
      )}
      <Earlier
        copy={copy}
        items={earlier.map((t) => ({ id: t.id, text: what(t), from: t.from, to: t.closedOn && (t.to === null || t.closedOn < t.to) ? t.closedOn : t.to }))}
      />
      {roles.session === null ? (
        <p className="mt-4 text-[15px] text-muted">{copy.add.noSession}</p>
      ) : (
        <AddTeachingForm school={school} copy={copy} person={person} roles={roles} onSaid={onSaid} />
      )}
    </section>
  );
}

function AddTeachingForm({
  school,
  copy,
  person,
  roles,
  onSaid,
}: {
  school: string;
  copy: StaffCopy;
  person: StaffView;
  roles: RolesContext;
  onSaid: (message: string) => void;
}) {
  const words = copy.add;
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [from, setFrom] = useState(() => todayInIndia());
  const action = useSetupAction();
  const idBase = useId();
  const klass = roles.classes.find((c) => c.id === classId) ?? null;
  const subject = klass?.subjects.find((s) => s.subjectId === subjectId) ?? null;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending || !subject) return;
    action.run(
      async () => {
        const missed: string[] = [];
        let made = 0;
        for (const sectionId of sectionIds) {
          const groupId = subject.groupBySection[sectionId];
          if (!groupId) continue;
          const label = klass!.sections.find((s) => s.id === sectionId)?.label ?? "";
          const r = await assignTeacher(school, { groupId, staffId: person.id, from });
          if (r.ok) made += 1;
          else missed.push(`${subject.name}, ${label} (${r.error})`);
        }
        if (made === 0) return { ok: false as const, error: missed.length > 0 ? words.missed(missed.join("; ")) : words.chooseClass };
        if (missed.length > 0) onSaid(words.missed(missed.join("; ")));
        return { ok: true as const };
      },
      {
        onDone: () => {
          setClassId("");
          setSubjectId("");
          setSectionIds([]);
          onSaid(copy.person.summaryTeaches(subject.name));
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-3 rounded-md border border-border px-4 py-4">
      <h3 className="font-heading font-semibold text-[18px] text-text">{copy.person.addTeaching}</h3>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <SelectField
          id={`${idBase}-class`}
          label={words.klass}
          value={classId}
          onChange={(e) => {
            setClassId(e.target.value);
            setSubjectId("");
            setSectionIds([]);
          }}
          width={WIDTH.name}
        >
          <option value="">{words.chooseClass}</option>
          {roles.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id={`${idBase}-subject`}
          label={words.subject}
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setSectionIds([]);
          }}
          disabled={!klass || klass.subjects.length === 0}
          width={WIDTH.name}
        >
          <option value="">{words.chooseSubject}</option>
          {(klass?.subjects ?? []).map((s) => (
            <option key={s.subjectId} value={s.subjectId}>
              {s.name}
            </option>
          ))}
        </SelectField>
      </div>
      {klass && klass.subjects.length === 0 ? <p className="text-[15px] text-muted">{words.noSubjects}</p> : null}
      {subject ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`${words.sections}, ${subject.name}`}>
          {klass!.sections.map((s) => {
            const hasGroup = Boolean(subject.groupBySection[s.id]);
            return (
              <CheckChip
                key={s.id}
                checked={sectionIds.includes(s.id)}
                disabled={!hasGroup}
                readOnly={action.pending}
                onChange={() => setSectionIds((all) => (all.includes(s.id) ? all.filter((x) => x !== s.id) : [...all, s.id]))}
              >
                {hasGroup ? s.label : words.noGroup(s.label)}
              </CheckChip>
            );
          })}
        </div>
      ) : null}
      <FromField idBase={idBase} copy={copy} from={from} setFrom={setFrom} pending={action.pending} />
      <div>
        <PrimaryButton type="submit" busy={action.pending} disabled={!subject || sectionIds.length === 0}>
          {action.pending ? words.adding : copy.person.addTeaching}
        </PrimaryButton>
      </div>
      <FormMessage error={action.error} />
    </form>
  );
}

// ─── Class teacher ───────────────────────────────────────────────────────────

function ClassTeacherPart({
  school,
  copy,
  person,
  held,
  roles,
  onSaid,
}: {
  school: string;
  copy: StaffCopy;
  person: StaffView;
  held: DutyItem[];
  roles: RolesContext;
  onSaid: (message: string) => void;
}) {
  const words = copy.person;
  const open = held.filter(isOpen);
  const earlier = held.filter((d) => !isOpen(d));
  const [sectionId, setSectionId] = useState("");
  const [from, setFrom] = useState(() => todayInIndia());
  const action = useSetupAction();
  const idBase = useId();
  const holderOf = new Map(roles.classTeachers.map((ct) => [ct.sectionId, ct] as const));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending || !sectionId) return;
    const label = roles.classes.flatMap((c) => c.sections).find((s) => s.id === sectionId)?.label ?? "";
    action.run(() => assignResponsibility(school, { staffId: person.id, code: "class_teacher", sectionId, from }), {
      onDone: () => {
        setSectionId("");
        onSaid(copy.classTeachers.assigned(person.name, copy.classTeachers.kinds.class_teacher ?? "Class teacher", label));
      },
    });
  }

  return (
    <section aria-labelledby="person-class-teacher" className={SECTION}>
      <h2 id="person-class-teacher" className={H2}>
        {words.classTeacher}
      </h2>
      {open.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">{words.classTeacherNone}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
          {open.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-5">
              <p className="text-[15px] text-text">
                {copy.add.classTeacherOf(d.where ?? "")} <span className="text-muted">· {since(words, d)}</span>
              </p>
              <EndOnForm
                label={words.endsOn}
                ariaLabel={words.endResponsibilityAria(copy.add.classTeacherOf(d.where ?? ""))}
                dateLabel={words.endsOn}
                confirmLabel={words.endIt}
                pendingLabel={words.ending}
                cancelLabel={ADMIN_COPY.common.cancel}
                min={d.from}
                onEnd={(on) => endResponsibility(school, d.id, on)}
                onDone={(on) => onSaid(saidEnded(words, on))}
              />
            </li>
          ))}
        </ul>
      )}
      <Earlier copy={copy} items={earlier.map((d) => ({ id: d.id, text: copy.add.classTeacherOf(d.where ?? ""), from: d.from, to: d.to }))} />
      {roles.session !== null && open.length === 0 ? (
        <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-3 rounded-md border border-border px-4 py-4">
          <h3 className="font-heading font-semibold text-[18px] text-text">{words.makeClassTeacher}</h3>
          <SelectField
            id={`${idBase}-section`}
            label={copy.add.classTeacher}
            hint={copy.add.classTeacherHint}
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            width={WIDTH.wide}
          >
            <option value="">{copy.add.noClassTeacher}</option>
            {roles.classes.map((c) => (
              <optgroup key={c.id} label={c.name}>
                {c.sections.map((s) => {
                  const holder = holderOf.get(s.id);
                  return (
                    <option key={s.id} value={s.id} disabled={holder !== undefined}>
                      {holder ? copy.add.hasClassTeacher(s.label, holder.name) : s.label}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </SelectField>
          <FromField idBase={idBase} copy={copy} from={from} setFrom={setFrom} pending={action.pending} />
          <div>
            <PrimaryButton type="submit" busy={action.pending} disabled={!sectionId}>
              {action.pending ? copy.classTeachers.assigning : copy.classTeachers.assign}
            </PrimaryButton>
          </div>
          <FormMessage error={action.error} />
        </form>
      ) : null}
    </section>
  );
}

// ─── other responsibilities ──────────────────────────────────────────────────

function DutiesPart({
  school,
  copy,
  person,
  held,
  options,
  kindKey,
  roles,
  onSaid,
}: {
  school: string;
  copy: StaffCopy;
  person: StaffView;
  held: DutyItem[];
  options: DutyOption[];
  kindKey: string | null;
  roles: RolesContext;
  onSaid: (message: string) => void;
}) {
  const words = copy.person;
  const open = held.filter(isOpen);
  const earlier = held.filter((d) => !isOpen(d));
  const text = (d: DutyItem) => (d.where ? `${d.label}: ${d.where}` : d.label);
  // The responsibilities usually held by this kind come first; any can be given.
  const usual = options.filter((o) => o.kind !== null && o.kind === kindKey);
  const rest = options.filter((o) => !(o.kind !== null && o.kind === kindKey));
  const [code, setCode] = useState("");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [from, setFrom] = useState(() => todayInIndia());
  const action = useSetupAction();
  const idBase = useId();
  const chosen = options.find((o) => o.code === code) ?? null;
  // A Leave approver may hold departments beside Classes (audit F-059).
  const byDepartment = chosen?.code === "leave_approver" && roles.departments.length > 0;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending || !chosen) return;
    action.run(
      () =>
        assignResponsibility(school, {
          staffId: person.id,
          code: chosen.code,
          classLevelIds: chosen.scope === "classes" ? classIds : null,
          departmentIds: byDepartment ? departmentIds : null,
          subjectId: chosen.scope === "subject" ? subjectId || null : null,
          from,
        }),
      {
        onDone: () => {
          setCode("");
          setClassIds([]);
          setDepartmentIds([]);
          setSubjectId("");
          onSaid(copy.responsibilities.list.assigned(person.name, chosen.label));
        },
      },
    );
  }

  return (
    <section aria-labelledby="person-duties" className={SECTION}>
      <h2 id="person-duties" className={H2}>
        {words.responsibilities}
      </h2>
      {open.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">{words.responsibilitiesNone}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
          {open.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-5">
              <p className="text-[15px] text-text">
                {text(d)} <span className="text-muted">· {since(words, d)}</span>
              </p>
              <EndOnForm
                label={words.endsOn}
                ariaLabel={words.endResponsibilityAria(text(d))}
                dateLabel={words.endsOn}
                confirmLabel={words.endIt}
                pendingLabel={words.ending}
                cancelLabel={ADMIN_COPY.common.cancel}
                min={d.from}
                onEnd={(on) => endResponsibility(school, d.id, on)}
                onDone={(on) => onSaid(saidEnded(words, on))}
              />
            </li>
          ))}
        </ul>
      )}
      <Earlier copy={copy} items={earlier.map((d) => ({ id: d.id, text: text(d), from: d.from, to: d.to }))} />
      {options.length > 0 ? (
        <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-3 rounded-md border border-border px-4 py-4">
          <h3 className="font-heading font-semibold text-[18px] text-text">{words.addResponsibility}</h3>
          <SelectField
            id={`${idBase}-code`}
            label={copy.responsibilities.list.fields.kind}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setClassIds([]);
              setDepartmentIds([]);
              setSubjectId("");
            }}
            width={WIDTH.wide}
          >
            <option value="">{copy.add.chooseResponsibility}</option>
            {usual.length > 0 ? (
              <optgroup label={copy.add.duties}>
                {usual.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {rest.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </SelectField>
          {chosen?.scope === "classes" ? (
            <div className="flex flex-col gap-2">
              <p className="text-[15px] text-muted">{copy.add.classesHint(chosen.code)}</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label={chosen.code === "in_charge" ? copy.add.chooseClasses : copy.add.chooseSomeClasses}>
                {roles.allClasses.map((c) => (
                  <CheckChip
                    key={c.id}
                    checked={classIds.includes(c.id)}
                    readOnly={action.pending}
                    onChange={() => setClassIds((all) => (all.includes(c.id) ? all.filter((x) => x !== c.id) : [...all, c.id]))}
                  >
                    {c.name}
                  </CheckChip>
                ))}
              </div>
            </div>
          ) : null}
          {byDepartment ? (
            <div className="flex flex-col gap-2">
              <p className="text-[15px] text-muted">{copy.add.departmentsHint}</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label={copy.add.chooseDepartments}>
                {roles.departments.map((d) => (
                  <CheckChip
                    key={d.id}
                    checked={departmentIds.includes(d.id)}
                    readOnly={action.pending}
                    onChange={() =>
                      setDepartmentIds((all) => (all.includes(d.id) ? all.filter((x) => x !== d.id) : [...all, d.id]))
                    }
                  >
                    {d.name}
                  </CheckChip>
                ))}
              </div>
              <p className="text-[15px] text-muted">{copy.add.leaveWholeSchool}</p>
            </div>
          ) : null}
          {chosen?.scope === "subject" ? (
            <SelectField
              id={`${idBase}-subject`}
              label={copy.add.subject}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              width={WIDTH.name}
            >
              <option value="">{copy.add.chooseSubject}</option>
              {roles.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </SelectField>
          ) : null}
          <FromField idBase={idBase} copy={copy} from={from} setFrom={setFrom} pending={action.pending} />
          <div>
            <PrimaryButton type="submit" busy={action.pending} disabled={!chosen}>
              {action.pending ? copy.responsibilities.list.assigning : copy.responsibilities.list.assign}
            </PrimaryButton>
          </div>
          <FormMessage error={action.error} />
        </form>
      ) : null}
    </section>
  );
}

// ─── abilities ───────────────────────────────────────────────────────────────

function AbilitiesPart({
  school,
  copy,
  person,
  abilities,
  choices,
  open,
  note,
  ownBus,
  roles,
  onSaid,
}: {
  school: string;
  copy: StaffCopy;
  person: StaffView;
  abilities: AbilityView[];
  choices: { code: string; sentence: string }[];
  open: boolean;
  note: string | null;
  /** A driver or a marshal: their sign-in opens their own bus and nothing here can add to it. */
  ownBus: boolean;
  roles: RolesContext;
  onSaid: (message: string) => void;
}) {
  const words = copy.abilities;
  const holds = (a: AbilityView) => a.ended === null && isOpen(a);
  const current = abilities.filter(holds);
  const earlier = abilities.filter((a) => !holds(a));
  const line = (a: AbilityView) => words.line(a.given ? words.given : words.takenAway, a.what, a.where);
  const [given, setGiven] = useState<"give" | "take">("give");
  const [code, setCode] = useState("");
  const [scope, setScope] = useState<AbilityScope>("school");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [sectionId, setSectionId] = useState("");
  const [from, setFrom] = useState(() => todayInIndia());
  const action = useSetupAction();
  const idBase = useId();

  // An ability for the whole school only (salaries) asks no "Where".
  const where: AbilityScope = isWholeSchoolOnly(code) ? "school" : scope;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    action.run(
      () =>
        recordAbility(school, {
          staffId: person.id,
          code,
          given: given === "give",
          scope: where,
          classLevelIds: where === "classes" ? classIds : null,
          sectionId: where === "section" ? sectionId || null : null,
          from,
        }),
      {
        onDone: () => {
          setCode("");
          setClassIds([]);
          setSectionId("");
          onSaid(words.recorded);
        },
      },
    );
  }

  return (
    <section aria-labelledby="person-abilities" className={SECTION}>
      <h2 id="person-abilities" className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>
      {note === null ? null : <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-text">{note}</p>}
      {current.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">{words.none}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
          {current.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-5">
              <p className="text-[15px] text-text">
                {line(a)}{" "}
                <span className="text-muted">
                  · {since(copy.person, a)}
                  {a.note ? `, ${a.note}` : null}
                </span>
              </p>
              <EndOnForm
                label={copy.person.endsOn}
                ariaLabel={words.endAria(line(a))}
                dateLabel={copy.person.endsOn}
                confirmLabel={copy.person.endIt}
                pendingLabel={copy.person.ending}
                cancelLabel={ADMIN_COPY.common.cancel}
                min={a.from}
                onEnd={(on) => endAbility(school, a.id, on)}
                onDone={(on) => onSaid(saidEnded(copy.person, on))}
              />
            </li>
          ))}
        </ul>
      )}
      <Earlier copy={copy} items={earlier.map((a) => ({ id: a.id, text: line(a), from: a.from, to: a.to, ended: a.ended }))} />
      {open ? (
        <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-4 rounded-md border border-border px-4 py-4">
          <ChoiceGroup
            name={`${idBase}-given`}
            legend={words.heading}
            legendHidden
            options={[
              { value: "give", label: words.give },
              { value: "take", label: words.take },
            ]}
            value={given}
            onChange={(v) => setGiven(v === "take" ? "take" : "give")}
            readOnly={action.pending}
          />
          <SelectField
            id={`${idBase}-ability`}
            label={words.ability}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            width={WIDTH.wide}
          >
            <option value="">{words.chooseAbilityOption}</option>
            {choices.map((c) => (
              <option key={c.code} value={c.code}>
                {c.sentence}
              </option>
            ))}
          </SelectField>
          {isWholeSchoolOnly(code) ? null : (
            <ChoiceGroup
              name={`${idBase}-where`}
              legend={words.where}
              options={[
                { value: "school", label: words.wholeSchool },
                { value: "classes", label: words.someClasses },
                { value: "section", label: words.oneSection },
              ]}
              value={scope}
              onChange={(v) => setScope(v === "classes" || v === "section" ? v : "school")}
              readOnly={action.pending}
            />
          )}
          {where === "classes" ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label={copy.add.chooseClasses}>
              {roles.allClasses.map((c) => (
                <CheckChip
                  key={c.id}
                  checked={classIds.includes(c.id)}
                  readOnly={action.pending}
                  onChange={() => setClassIds((all) => (all.includes(c.id) ? all.filter((x) => x !== c.id) : [...all, c.id]))}
                >
                  {c.name}
                </CheckChip>
              ))}
            </div>
          ) : null}
          {where === "section" ? (
            <SelectField
              id={`${idBase}-section`}
              label={words.section}
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              width={WIDTH.name}
            >
              <option value="">{words.chooseSection}</option>
              {roles.classes.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {c.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </SelectField>
          ) : null}
          <FromField idBase={idBase} copy={copy} from={from} setFrom={setFrom} pending={action.pending} />
          <div>
            <PrimaryButton type="submit" busy={action.pending}>
              {action.pending ? words.recording : words.record}
            </PrimaryButton>
          </div>
          <FormMessage error={action.error} />
        </form>
      ) : (
        <p className="mt-4 text-[15px] text-muted">{ownBus ? words.errors.ownBusOnly : person.signIn ? words.errors.notForAdmin : words.errors.noSignIn}</p>
      )}
    </section>
  );
}

// ─── shared parts ────────────────────────────────────────────────────────────

function FromField({
  idBase,
  copy,
  from,
  setFrom,
  pending,
}: {
  idBase: string;
  copy: StaffCopy;
  from: string;
  setFrom: (v: string) => void;
  pending: boolean;
}) {
  return (
    <TextField
      id={`${idBase}-from`}
      type="date"
      label={copy.add.from}
      value={from}
      onChange={(e) => setFrom(e.target.value)}
      readOnly={pending}
      after={dayWithWeekday(from)}
      width={WIDTH.date}
      frameClassName="w-full sm:w-auto"
    />
  );
}

function Earlier({ copy, items }: { copy: StaffCopy; items: { id: string; text: string; from: string; to: string | null; ended?: string | null }[] }) {
  if (items.length === 0) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
        {copy.person.teachingEarlier(items.length)}
      </summary>
      <ul className="mt-1 text-[15px] text-muted">
        {items.map((i) => (
          <li key={i.id} className="py-0.5">
            {i.text} · {i.ended ?? copy.person.fromTo(day(i.from), i.to ? day(i.to) : "")}
          </li>
        ))}
      </ul>
    </details>
  );
}
