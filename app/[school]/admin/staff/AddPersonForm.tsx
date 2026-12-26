"use client";

/**
 * Adding a person in one flow (#225, docs/staff-kinds.md section 8): the kind
 * of account, then that kind's post titles, then what they do.
 *
 * - A teacher: each subject they teach with its Class and Sections, and the
 *   Section they are Class teacher of. The Classes a post title usually
 *   teaches come first (NTT pre-primary, PRT I to V, TGT VI to X, PGT XI and
 *   XII, PET any), and any Class can be chosen: Rahat suggests and never
 *   limits (the owner). A Section has one Class teacher at a time, so one
 *   that has one is shown with their name and cannot be chosen here.
 * - The Principal kind: the part of the school they lead (the whole school,
 *   or some Classes) and their duties.
 * - Every other kind: their post title, and the responsibilities offered to
 *   that kind, if any.
 *
 * The person is added by addStaffMember, exactly as before; what they do is
 * then recorded by recordWhatTheyDo, which uses the same checked actions as
 * Who teaches what and the Class teachers list. Anything refused there is
 * named after "Not recorded", for the admin to finish on the person's page.
 */

import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import { addStaffMember } from "@/app/actions/setup-staff";
import { recordWhatTheyDo, type WhatTheyDo } from "@/app/actions/setup-staff-roles";
import { isBusKind } from "@/lib/school/bus-kinds";
import { dayWithWeekday } from "@/lib/school/dates";
import { isUsualLevel, offeredWithKind } from "@/lib/school/presets";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { todayInIndia } from "../subjects/logic";
import { PrimaryButton, TextButton } from "../ui/buttons";
import CheckChip from "../ui/CheckChip";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { staffCopy } from "./copy";
import type { DutyOption, TitleOption } from "./options";
import type { RolesContext, TeachableClass } from "./roles-read";
import type { KindOption } from "./options";


type TeachingRow = { key: number; classId: string; subjectId: string; sectionIds: string[] };
type FormField = Extract<SetupField, "name" | "email" | "kind" | "designation" | "joinedOn">;
const FORM_FIELDS: readonly SetupField[] = ["name", "email", "kind", "designation", "joinedOn"];

/** Each part has a page of its own under Staff (Harsh, 13 December 2026), so its heading is the page's. */
const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight focus:outline-none";
const H3 = "font-heading font-semibold text-[22px] leading-[1.3] text-text";

export default function AddPersonForm({
  school,
  terms,
  kinds,
  titles,
  duties,
  roles,
}: {
  school: string;
  terms: Terms;
  kinds: KindOption[];
  titles: TitleOption[];
  duties: DutyOption[];
  roles: RolesContext;
}) {
  const copy = staffCopy(terms);
  const words = copy.add;
  const offered = kinds.filter((k) => k.active);
  // Most staff are teachers, so the Teacher kind is chosen to begin with.
  const firstKind =
    offered.find((k) => k.builtInKey === "teacher") ?? offered.find((k) => k.builtInKey !== "admin") ?? offered[0];

  const [kindId, setKindId] = useState(firstKind?.id ?? "");
  const [titleId, setTitleId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [joinedOn, setJoinedOn] = useState("");
  const [from, setFrom] = useState(() => todayInIndia());
  const [rows, setRows] = useState<TeachingRow[]>([{ key: 1, classId: "", subjectId: "", sectionIds: [] }]);
  const [classTeacherOf, setClassTeacherOf] = useState("");
  const [leads, setLeads] = useState<"school" | "classes">("school");
  const [leadClasses, setLeadClasses] = useState<string[]>([]);
  const [chosenDuties, setChosenDuties] = useState<Record<string, { subjectId: string; classIds: string[] }>>({});
  const [field, setField] = useState<FormField | null>(null);
  const [summary, setSummary] = useState<{ text: string; missed: string | null; id: string; name: string } | null>(null);
  const nextKey = useRef(2);
  const refs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    kind: useRef<HTMLSelectElement>(null),
    designation: useRef<HTMLSelectElement>(null),
    joinedOn: useRef<HTMLInputElement>(null),
  };
  const action = useSetupAction();
  const idBase = useId();

  const kind = offered.find((k) => k.id === kindId) ?? null;
  const family = kind?.builtInKey === "teacher" ? "teacher" : kind?.builtInKey === "principal" ? "principal" : "other";
  // A driver or a marshal signs in too, to their own bus, and may be added before the school has their address.
  const onABus = isBusKind(kind?.builtInKey);
  const asksEmail = !kind?.noSignIn || onABus;
  const kindTitles = titles.filter((t) => !t.archived && t.kindId === kindId);
  const untiedTitles = titles.filter((t) => !t.archived && t.kindId === null);
  const title = titles.find((t) => t.id === titleId) ?? null;
  const kindDuties = duties.filter(
    (d) => !d.archived && kind !== null && offeredWithKind(d, kind) && d.code !== "in_charge" && d.scope !== "section",
  );
  const sectionLabel = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of roles.classes) for (const s of c.sections) m.set(s.id, s.label);
    return m;
  }, [roles.classes]);
  const classTeacherOfSection = new Map(roles.classTeachers.map((ct) => [ct.sectionId, ct.name] as const));

  function chooseKind(id: string) {
    setKindId(id);
    // A title belongs to its kind: one chosen for another kind is let go.
    const t = titles.find((x) => x.id === titleId);
    if (t && t.kindId !== null && t.kindId !== id) setTitleId("");
    setChosenDuties({});
  }

  function setRow(key: number, patch: Partial<TeachingRow>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function plan(): WhatTheyDo {
    const teaching: WhatTheyDo["teaching"] = [];
    let classTeacher: WhatTheyDo["classTeacherOf"] = null;
    const responsibilities: WhatTheyDo["responsibilities"] = [];
    if (family === "teacher") {
      for (const r of rows) {
        const klass = roles.classes.find((c) => c.id === r.classId);
        const subject = klass?.subjects.find((s) => s.subjectId === r.subjectId);
        if (!klass || !subject) continue;
        for (const sectionId of r.sectionIds) {
          const groupId = subject.groupBySection[sectionId];
          if (groupId) teaching.push({ groupId, label: `${subject.name}, ${sectionLabel.get(sectionId) ?? ""}` });
        }
      }
      if (classTeacherOf) classTeacher = { sectionId: classTeacherOf, label: sectionLabel.get(classTeacherOf) ?? "" };
    }
    if (family === "principal" && leads === "classes" && leadClasses.length > 0) {
      const names = roles.allClasses.filter((c) => leadClasses.includes(c.id)).map((c) => c.name);
      responsibilities.push({
        code: "in_charge",
        label: `${duties.find((d) => d.code === "in_charge")?.label ?? "In charge"}: ${names.join(", ")}`,
        classLevelIds: leadClasses,
      });
    }
    for (const d of kindDuties) {
      const chosen = chosenDuties[d.code];
      if (!chosen) continue;
      const names = roles.allClasses.filter((c) => chosen.classIds.includes(c.id)).map((c) => c.name);
      responsibilities.push({
        code: d.code,
        label: names.length > 0 ? `${d.label}: ${names.join(", ")}` : d.label,
        subjectId: d.scope === "subject" ? chosen.subjectId || null : null,
        ...(names.length > 0 ? { classLevelIds: chosen.classIds } : {}),
      });
    }
    return { from, teaching, classTeacherOf: classTeacher, responsibilities };
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = name.trim().replace(/\s+/g, " ");
    setField(null);
    setSummary(null);
    if (family === "principal" && leads === "classes" && leadClasses.length === 0) {
      action.setError(words.chooseClasses);
      return;
    }
    action.run(
      async () => {
        const added = await addStaffMember(school, {
          name,
          email: asksEmail ? email : "",
          kindId,
          designationId: titleId || null,
          joinedOn: joinedOn || null,
        });
        if (!added.ok) {
          const at = added.field && FORM_FIELDS.includes(added.field) ? (added.field as FormField) : null;
          setField(at);
          if (at) setTimeout(() => refs[at].current?.focus(), 0);
          return added;
        }
        const work = plan();
        let recorded = 0;
        let missed: string | null = null;
        if (work.teaching.length + work.responsibilities.length + (work.classTeacherOf ? 1 : 0) > 0) {
          const done = await recordWhatTheyDo(school, added.id, work);
          if (done.ok) {
            recorded = done.recorded;
            if (done.missed.length > 0) missed = words.missed(done.missed.map((m) => `${m.label} (${m.error})`).join("; "));
          } else {
            missed = words.missed(done.error);
          }
        }
        setSummary({
          text: `${copy.list.added(typed, added.signIn, added.emailed)} ${words.done(recorded)}`.trim(),
          missed,
          id: added.id,
          name: typed,
        });
        return { ok: true as const, id: added.id };
      },
      {
        onDone: () => {
          setName("");
          setEmail("");
          setTitleId("");
          setJoinedOn("");
          setRows([{ key: nextKey.current++, classId: "", subjectId: "", sectionIds: [] }]);
          setClassTeacherOf("");
          setLeads("school");
          setLeadClasses([]);
          setChosenDuties({});
          refs.name.current?.focus();
        },
      },
    );
  }

  const errorFor = (at: FormField) => (field === at ? action.error : null);

  return (
    <section aria-labelledby={`${idBase}-heading`} className="min-w-0 rounded-md border border-border px-5 py-5 sm:px-7 sm:py-6">
      <h1 id={`${idBase}-heading`} className={H1}>
        {words.heading}
      </h1>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>

      <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-6">
        {/* 1. Kind, then post title */}
        <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
          <SelectField
            ref={refs.kind}
            id={`${idBase}-kind`}
            label={copy.fields.kind}
            hint={words.kindHint}
            value={kindId}
            onChange={(e) => {
              if (!action.pending) chooseKind(e.target.value);
            }}
            aria-readonly={action.pending || undefined}
            error={errorFor("kind")}
            width={WIDTH.name}
            frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
          >
            {offered.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            ref={refs.designation}
            id={`${idBase}-title`}
            label={copy.fields.designation}
            hint={words.titleHint}
            value={titleId}
            onChange={(e) => {
              if (!action.pending) setTitleId(e.target.value);
            }}
            aria-readonly={action.pending || undefined}
            error={errorFor("designation")}
            width={WIDTH.name}
            frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
          >
            <option value="">{words.noTitle}</option>
            {kindTitles.length > 0 ? (
              <optgroup label={kind?.name ?? ""}>
                {kindTitles.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {untiedTitles.length > 0 ? (
              <optgroup label={copy.designations.untied}>
                {untiedTitles.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </SelectField>
        </div>

        {/* 2. Who they are */}
        <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
          <TextField
            ref={refs.name}
            id={`${idBase}-name`}
            label={copy.fields.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            readOnly={action.pending}
            autoComplete="off"
            error={errorFor("name")}
            width={WIDTH.name}
            frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
          />
          {asksEmail ? (
            <TextField
              ref={refs.email}
              id={`${idBase}-email`}
              type="email"
              inputMode="email"
              label={copy.fields.email}
              optional={onABus ? copy.fields.optional : undefined}
              hint={onABus ? copy.fields.busEmailHint : copy.fields.emailHint}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={action.pending}
              autoComplete="off"
              error={errorFor("email")}
              width={WIDTH.wide}
            />
          ) : null}
          <TextField
            ref={refs.joinedOn}
            id={`${idBase}-joined`}
            type="date"
            label={copy.fields.joinedOn}
            optional={copy.fields.optional}
            value={joinedOn}
            onChange={(e) => setJoinedOn(e.target.value)}
            readOnly={action.pending}
            error={errorFor("joinedOn")}
            after={dayWithWeekday(joinedOn)}
            width={WIDTH.date}
            frameClassName="w-full sm:w-auto"
          />
        </div>

        {/* 3. What they do */}
        <div className="flex flex-col gap-5 border-t border-border pt-5">
          <h3 className={H3}>{words.whatTheyDo}</h3>
          {family === "teacher" ? (
            roles.session === null ? (
              <p className="text-[15px] text-muted">{words.noSession}</p>
            ) : (
              <TeacherPart
                idBase={idBase}
                words={words}
                rows={rows}
                classes={roles.classes}
                titleName={title?.name ?? null}
                titleUsual={title?.usual ?? null}
                pending={action.pending}
                onRow={setRow}
                onAdd={() => setRows((all) => [...all, { key: nextKey.current++, classId: "", subjectId: "", sectionIds: [] }])}
                onRemove={(key) => setRows((all) => all.filter((r) => r.key !== key))}
                classTeacherOf={classTeacherOf}
                onClassTeacher={setClassTeacherOf}
                classTeacherName={(sectionId) => classTeacherOfSection.get(sectionId) ?? null}
              />
            )
          ) : null}

          {family === "principal" ? (
            <div className="flex flex-col gap-3">
              <ChoiceGroup
                name={`${idBase}-leads`}
                legend={words.leads}
                hint={words.leadsHint}
                options={[
                  { value: "school", label: words.wholeSchool },
                  { value: "classes", label: words.someClasses },
                ]}
                value={leads}
                onChange={(v) => setLeads(v === "classes" ? "classes" : "school")}
                readOnly={action.pending}
              />
              {leads === "classes" ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label={words.chooseClasses}>
                  {roles.allClasses.map((c) => (
                    <CheckChip
                      key={c.id}
                      checked={leadClasses.includes(c.id)}
                      readOnly={action.pending}
                      onChange={() =>
                        setLeadClasses((all) => (all.includes(c.id) ? all.filter((x) => x !== c.id) : [...all, c.id]))
                      }
                    >
                      {c.name}
                    </CheckChip>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {kindDuties.length > 0 ? (
            <fieldset className="min-w-0">
              <legend className="text-[15px] font-medium text-text">{words.duties}</legend>
              <p className="mt-1 text-[15px] leading-[1.5] text-muted">{words.dutiesHint}</p>
              <div className="mt-2 flex flex-col gap-2">
                {kindDuties.map((d) => {
                  const on = chosenDuties[d.code] !== undefined;
                  return (
                    <div key={d.code} className="flex flex-wrap items-center gap-3">
                      <CheckChip
                        checked={on}
                        readOnly={action.pending}
                        onChange={() =>
                          setChosenDuties((all) => {
                            const next = { ...all };
                            if (on) delete next[d.code];
                            else next[d.code] = { subjectId: "", classIds: [] };
                            return next;
                          })
                        }
                      >
                        {d.label}
                      </CheckChip>
                      {on && d.scope === "subject" ? (
                        <SelectField
                          id={`${idBase}-duty-${d.code}`}
                          label={words.dutySubject(d.label)}
                          value={chosenDuties[d.code]?.subjectId ?? ""}
                          onChange={(e) =>
                            setChosenDuties((all) => ({ ...all, [d.code]: { subjectId: e.target.value, classIds: [] } }))
                          }
                          width={WIDTH.name}
                        >
                          <option value="">{words.chooseSubject}</option>
                          {roles.subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </SelectField>
                      ) : null}
                      {on && d.code === "section_allotment" ? (
                        // The Classes whose children they place; none chosen is the whole school, said in words.
                        <div className="w-full rounded-md border border-border px-4 py-3">
                          <p className="text-[15px] leading-[1.5] text-muted">{`${words.classesHint(d.code)} ${words.noneIsWholeSchool}`}</p>
                          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={words.chooseSomeClasses}>
                            {roles.allClasses.map((c) => (
                              <CheckChip
                                key={c.id}
                                checked={chosenDuties[d.code]?.classIds.includes(c.id) ?? false}
                                readOnly={action.pending}
                                onChange={() =>
                                  setChosenDuties((all) => {
                                    const was = all[d.code]?.classIds ?? [];
                                    return { ...all, [d.code]: { subjectId: "", classIds: was.includes(c.id) ? was.filter((x) => x !== c.id) : [...was, c.id] } };
                                  })
                                }
                              >
                                {c.name}
                              </CheckChip>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ) : family === "other" ? (
            <p className="text-[15px] text-muted">{words.nothingMore}</p>
          ) : null}

          {family !== "other" || kindDuties.length > 0 ? (
            <TextField
              id={`${idBase}-from`}
              type="date"
              label={words.from}
              hint={words.fromHint}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              readOnly={action.pending}
              after={dayWithWeekday(from)}
              width={WIDTH.date}
              frameClassName="w-full sm:w-auto"
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? words.adding : words.heading}
          </PrimaryButton>
        </div>
        <FormMessage error={field ? null : action.error} done={summary?.text ?? null} />
        {summary?.missed ? <p className="text-[15px] text-primary-hover">{summary.missed}</p> : null}
        {summary ? (
          <p className="text-[15px]">
            <Link href={`/${school}/admin/staff/${summary.id}`} className="underline underline-offset-4 decoration-muted hover:decoration-text">
              {words.open(summary.name)}
            </Link>
          </p>
        ) : null}
      </form>
    </section>
  );
}

// ─── a teacher: subjects, Classes, Sections, and Class teacher ──────────────

function TeacherPart({
  idBase,
  words,
  rows,
  classes,
  titleName,
  titleUsual,
  pending,
  onRow,
  onAdd,
  onRemove,
  classTeacherOf,
  onClassTeacher,
  classTeacherName,
}: {
  idBase: string;
  words: ReturnType<typeof staffCopy>["add"];
  rows: TeachingRow[];
  classes: TeachableClass[];
  titleName: string | null;
  titleUsual: { from: number; to: number } | null;
  pending: boolean;
  onRow: (key: number, patch: Partial<TeachingRow>) => void;
  onAdd: () => void;
  onRemove: (key: number) => void;
  classTeacherOf: string;
  onClassTeacher: (sectionId: string) => void;
  classTeacherName: (sectionId: string) => string | null;
}) {
  const usual = titleUsual ? classes.filter((c) => isUsualLevel({ usualLevels: titleUsual }, c.level)) : classes;
  const other = titleUsual ? classes.filter((c) => !isUsualLevel({ usualLevels: titleUsual }, c.level)) : [];

  const classOptions = (
    <>
      {titleUsual && titleName ? (
        <>
          <optgroup label={words.usualClasses}>
            {usual.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
          {other.length > 0 ? (
            <optgroup label={words.otherClasses}>
              {other.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </>
      ) : (
        classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="min-w-0">
        <legend className="text-[15px] font-medium text-text">{words.teaches}</legend>
        <p className="mt-1 max-w-[70ch] text-[15px] leading-[1.5] text-muted">{words.teachesHint(titleUsual ? titleName : null)}</p>
        <div className="mt-3 flex flex-col gap-4">
          {rows.map((r, i) => {
            const klass = classes.find((c) => c.id === r.classId) ?? null;
            const subject = klass?.subjects.find((s) => s.subjectId === r.subjectId) ?? null;
            return (
              <div key={r.key} className="flex flex-col gap-3 rounded-md border border-border px-4 py-3">
                <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
                  <SelectField
                    id={`${idBase}-row${r.key}-class`}
                    label={words.klass}
                    value={r.classId}
                    onChange={(e) => {
                      if (!pending) onRow(r.key, { classId: e.target.value, subjectId: "", sectionIds: [] });
                    }}
                    aria-readonly={pending || undefined}
                    width={WIDTH.name}
                  >
                    <option value="">{words.chooseClass}</option>
                    {classOptions}
                  </SelectField>
                  <SelectField
                    id={`${idBase}-row${r.key}-subject`}
                    label={words.subject}
                    value={r.subjectId}
                    onChange={(e) => {
                      if (!pending) onRow(r.key, { subjectId: e.target.value, sectionIds: [] });
                    }}
                    aria-readonly={pending || undefined}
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
                  {rows.length > 1 ? (
                    <TextButton type="button" aria-label={words.removeSubjectAria(i + 1)} onClick={() => onRemove(r.key)}>
                      {words.removeSubject}
                    </TextButton>
                  ) : null}
                </div>
                {klass && klass.subjects.length === 0 ? <p className="text-[15px] text-muted">{words.noSubjects}</p> : null}
                {subject ? (
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`${words.sections}, ${subject.name}`}>
                    {klass!.sections.map((s) => {
                      const hasGroup = Boolean(subject.groupBySection[s.id]);
                      return (
                        <CheckChip
                          key={s.id}
                          checked={r.sectionIds.includes(s.id)}
                          disabled={!hasGroup}
                          readOnly={pending}
                          onChange={() =>
                            onRow(r.key, {
                              sectionIds: r.sectionIds.includes(s.id)
                                ? r.sectionIds.filter((x) => x !== s.id)
                                : [...r.sectionIds, s.id],
                            })
                          }
                        >
                          {hasGroup ? s.label : words.noGroup(s.label)}
                        </CheckChip>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-3">
          <TextButton type="button" onClick={onAdd}>
            {words.addSubject}
          </TextButton>
        </div>
      </fieldset>

      <SelectField
        id={`${idBase}-class-teacher`}
        label={words.classTeacher}
        hint={words.classTeacherHint}
        value={classTeacherOf}
        onChange={(e) => {
          if (!pending) onClassTeacher(e.target.value);
        }}
        aria-readonly={pending || undefined}
        width={WIDTH.wide}
      >
        <option value="">{words.noClassTeacher}</option>
        {classes.map((c) => (
          <optgroup key={c.id} label={c.name}>
            {c.sections.map((s) => {
              const holder = classTeacherName(s.id);
              return (
                <option key={s.id} value={s.id} disabled={holder !== null}>
                  {holder ? words.hasClassTeacher(s.label, holder) : s.label}
                </option>
              );
            })}
          </optgroup>
        ))}
      </SelectField>
    </div>
  );
}
