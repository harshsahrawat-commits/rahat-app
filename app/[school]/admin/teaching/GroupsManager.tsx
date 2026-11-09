"use client";

/**
 * The bottom of "Who teaches what": the groups the admin makes (a subject
 * chosen by each child, a practical in batches, extra lessons). Make one with
 * a subject, a name and the Sections its children come from; add a Section
 * later; assign and end its teachers (TeacherList); close it when it is over.
 * A closed group stays under "Earlier" with its teachers. Every change goes
 * through app/actions/setup-teaching.ts, which the database checks again.
 */

import { useId, useRef, useState } from "react";
import { addGroupSection, closeGroup, createGroup, setGroupChildren } from "@/app/actions/setup-teaching";
import { dayInWords } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import type { SectionWithLabel, StaffOption } from "../structure-reads";
import { ConfirmRemove, PrimaryButton, TextButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import Parts from "../ui/Parts";
import { useSetupAction } from "../ui/useSetupAction";
import { teachingCopy, type TeachingCopy } from "./copy";
import TeacherList, { type TeacherView } from "./TeacherList";

export type CustomGroupView = {
  id: string;
  name: string;
  subjectName: string;
  sectionIds: string[];
  sectionLabels: string[];
  closedOn: string | null;
  open: TeacherView[];
  earlier: TeacherView[];
  /**
   * The children placed today in its Sections, and those ticked (its open
   * memberships); null when they cannot change here (a closed group, or a
   * session other than the current one).
   */
  children: { placed: GroupChildView[]; ticked: string[] } | null;
};

export type GroupChildView = { id: string; name: string; sectionId: string; sectionLabel: string };

export type NamedOption = { id: string; name: string };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const H3 = "font-heading font-semibold text-[18px] leading-[1.3] text-text";

export default function GroupsManager({
  school,
  terms,
  session,
  subjects,
  sections,
  groups,
  staff,
}: {
  school: string;
  terms: Terms;
  session: { id: string; name: string };
  /** The subjects the school offers, by name. */
  subjects: readonly NamedOption[];
  /** The shown session's Sections, in the school's order. */
  sections: readonly SectionWithLabel[];
  /** The admin's own groups this session, open and closed, oldest first. */
  groups: readonly CustomGroupView[];
  staff: readonly StaffOption[];
}) {
  const copy = teachingCopy(terms);
  const words = copy.groups;
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const open = groups.filter((g) => g.closedOn === null);
  const closed = groups.filter((g) => g.closedOn !== null);

  return (
    <section aria-labelledby="own-groups" className="min-w-0">
      <h2 id="own-groups" ref={heading} tabIndex={-1} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>

      <MakeGroupForm school={school} copy={copy} session={session} subjects={subjects} sections={sections} onMade={setAnnounce} />

      <div className="mt-6">
        <FormMessage done={announce} />
      </div>
      {open.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">{words.empty}</p>
      ) : (
        <ul aria-label={words.listLabel(session.name)} className="mt-2 grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:grid-cols-3">
          {open.map((g) => (
            <li key={g.id} className="min-w-0 rounded-md border border-border bg-surface px-4 py-3 sm:px-5">
              <GroupCard
                school={school}
                copy={copy}
                group={g}
                sections={sections}
                staff={staff}
                onSaid={setAnnounce}
                onClosed={(message) => {
                  setAnnounce(message);
                  heading.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {closed.length > 0 ? (
        <details className="mt-6">
          <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
            {words.earlier(closed.length)}
          </summary>
          <ul className="mt-3 grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:grid-cols-3">
            {closed.map((g) => (
              <li key={g.id} className="min-w-0 rounded-md border border-border bg-bg px-4 py-3 sm:px-5">
                <h3 className={H3}>{g.name}</h3>
                <p className="text-[15px] text-muted">
                  <Parts
                    parts={[
                      g.subjectName,
                      g.sectionLabels.length > 0 ? words.from(g.sectionLabels) : words.fromNone,
                      words.closedOn(dayInWords(g.closedOn!) ?? g.closedOn!),
                    ]}
                  />
                </p>
                <div className="mt-2">
                  <TeacherList
                    school={school}
                    copy={copy}
                    groupId={g.id}
                    what={g.name}
                    closed
                    open={g.open}
                    earlier={g.earlier}
                    staff={staff}
                    onSaid={setAnnounce}
                  />
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// ─── one open group ──────────────────────────────────────────────────────────

function GroupCard({
  school,
  copy,
  group,
  sections,
  staff,
  onSaid,
  onClosed,
}: {
  school: string;
  copy: TeachingCopy;
  group: CustomGroupView;
  sections: readonly SectionWithLabel[];
  staff: readonly StaffOption[];
  onSaid: (message: string) => void;
  onClosed: (message: string) => void;
}) {
  const words = copy.groups;
  const close = useSetupAction();
  // One Class per group (#188): only the group's own Class's other Sections.
  const groupClass = sections.find((s) => group.sectionIds.includes(s.id))?.classLevelId;
  const notIn = sections.filter(
    (s) => !group.sectionIds.includes(s.id) && (groupClass === undefined || s.classLevelId === groupClass),
  );

  return (
    <div className="min-w-0">
      <h3 className={H3}>{group.name}</h3>
      <p className="text-[15px] text-muted">
        <Parts parts={[group.subjectName, group.sectionLabels.length > 0 ? words.from(group.sectionLabels) : words.fromNone]} />
      </p>
      <div className="mt-2">
        <TeacherList
          school={school}
          copy={copy}
          groupId={group.id}
          what={group.name}
          closed={false}
          open={group.open}
          earlier={group.earlier}
          staff={staff}
          onSaid={onSaid}
        />
      </div>
      {group.children ? <GroupChildren school={school} copy={copy} group={group} pupils={group.children} onSaid={onSaid} /> : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 pt-2">
        {notIn.length > 0 ? <AddSectionForm school={school} copy={copy} group={group} sections={notIn} onDone={onSaid} /> : null}
        <ConfirmRemove
          label={words.close}
          ariaLabel={words.closeAria(group.name)}
          question={words.closeQuestion(group.name)}
          confirmLabel={words.closeConfirm}
          pendingLabel={words.closing}
          cancelLabel={ADMIN_COPY.common.cancel}
          pending={close.pending}
          error={close.error}
          onConfirm={() =>
            close.run(() => closeGroup(school, group.id), {
              onDone: () => onClosed(words.closed(group.name)),
            })
          }
        />
      </div>
    </div>
  );
}

/**
 * The children of a group the admin made (the My calendar plan, pull request
 * 7): how many are in it, and "Choose children", which ticks them from those
 * placed today in its Sections, Section by Section. Save sends the whole list;
 * the database makes the group match it from today.
 */
function GroupChildren({
  school,
  copy,
  group,
  pupils,
  onSaid,
}: {
  school: string;
  copy: TeachingCopy;
  group: CustomGroupView;
  pupils: { placed: GroupChildView[]; ticked: string[] };
  onSaid: (message: string) => void;
}) {
  const words = copy.children;
  const placedIds = new Set(pupils.placed.map((c) => c.id));
  // Only a child still placed in its Sections can stay ticked: Save ends the others.
  const start = pupils.ticked.filter((id) => placedIds.has(id));
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<string[]>(start);
  const action = useSetupAction();
  const idBase = useId();

  const bySection: { id: string; label: string; children: GroupChildView[] }[] = [];
  for (const c of pupils.placed) {
    const last = bySection[bySection.length - 1];
    if (last && last.id === c.sectionId) last.children.push(c);
    else bySection.push({ id: c.sectionId, label: c.sectionLabel, children: [c] });
  }

  function toggle(id: string) {
    if (action.pending) return;
    setChosen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  }
  function toggleAll(ids: string[], on: boolean) {
    if (action.pending) return;
    setChosen((now) => (on ? [...new Set([...now, ...ids])] : now.filter((x) => !ids.includes(x))));
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    action.run(() => setGroupChildren(school, group.id, chosen), {
      onDone: (r) => {
        setAsking(false);
        onSaid(words.saved(group.name, r.added, r.left));
      },
    });
  }

  return (
    <div className="mt-2 border-t border-border/60 pt-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-text">
        <span>
          <span className="font-medium">{words.heading}:</span> {words.count(start.length)}
        </span>
        {!asking ? (
          pupils.placed.length > 0 ? (
            <TextButton
              type="button"
              aria-label={words.chooseAria(group.name)}
              onClick={() => {
                setChosen(start);
                action.setError(null);
                setAsking(true);
              }}
            >
              {words.choose}
            </TextButton>
          ) : (
            <span className="text-muted">{words.noneToTick}</span>
          )
        ) : null}
      </p>
      {asking ? (
        <form noValidate onSubmit={submit} className="mt-2 flex flex-col gap-3">
          <fieldset className="min-w-0" aria-describedby={`${idBase}-hint`}>
            <legend className="text-[15px] font-medium text-text">{words.legend(group.name)}</legend>
            <p id={`${idBase}-hint`} className="mt-1 max-w-[60ch] text-[15px] leading-[1.5] text-muted">
              {words.hint}
            </p>
            <div className="mt-2 flex flex-col gap-3">
              {bySection.map((sec) => {
                const ids = sec.children.map((c) => c.id);
                const all = ids.every((id) => chosen.includes(id));
                return (
                  <div key={sec.id} className="min-w-0">
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-[15px] font-medium text-text">
                      <input type="checkbox" checked={all} onChange={() => toggleAll(ids, !all)} className="h-4 w-4 accent-primary" />
                      {words.allOf(sec.label)}
                    </label>
                    <div className="mt-1 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                      {sec.children.map((c) => (
                        <label key={c.id} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-[15px] text-text">
                          <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-primary" />
                          {c.name}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={action.pending}>
              {action.pending ? words.saving : words.save}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {ADMIN_COPY.common.cancel}
            </TextButton>
          </div>
          <FormMessage error={action.error} />
        </form>
      ) : null}
    </div>
  );
}

function AddSectionForm({
  school,
  copy,
  group,
  sections,
  onDone,
}: {
  school: string;
  copy: TeachingCopy;
  group: CustomGroupView;
  sections: readonly SectionWithLabel[];
  onDone: (message: string) => void;
}) {
  const words = copy.groups;
  const [asking, setAsking] = useState(false);
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  const action = useSetupAction();
  const idBase = useId();

  if (!asking) {
    return (
      <TextButton type="button" aria-label={words.addSectionAria(group.name)} onClick={() => setAsking(true)}>
        {words.addSection}
      </TextButton>
    );
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const label = sections.find((s) => s.id === sectionId)?.label ?? "";
    action.run(() => addGroupSection(school, group.id, sectionId), {
      onDone: () => {
        setAsking(false);
        onDone(words.sectionAdded(label, group.name));
      },
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex w-full flex-col gap-3 py-2">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <SelectField
          id={`${idBase}-section`}
          label={words.addSectionLabel}
          value={sectionId}
          onChange={(e) => {
            if (!action.pending) setSectionId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          width={WIDTH.short}
          frameClassName="w-full sm:w-auto"
        >
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </SelectField>
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.addingSection : words.addSection}
        </PrimaryButton>
        <TextButton type="button" onClick={() => setAsking(false)}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={action.error} />
    </form>
  );
}

// ─── making one ──────────────────────────────────────────────────────────────

type Field = Extract<SetupField, "subject" | "name" | "sections">;

function MakeGroupForm({
  school,
  copy,
  session,
  subjects,
  sections,
  onMade,
}: {
  school: string;
  copy: TeachingCopy;
  session: { id: string; name: string };
  subjects: readonly NamedOption[];
  sections: readonly SectionWithLabel[];
  onMade: (message: string) => void;
}) {
  const words = copy.groups;
  const [subjectId, setSubjectId] = useState("");
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [field, setField] = useState<Field | null>(null);
  const subjectRef = useRef<HTMLSelectElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const sectionsRef = useRef<HTMLFieldSetElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  function toggle(id: string) {
    if (action.pending) return;
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }

  // The Sections in the school's order of Classes, one row per Class. Once one
  // is ticked, the other Classes' Sections are switched off: a group draws
  // from one Class (#188).
  const byClass: { id: string; name: string; sections: SectionWithLabel[] }[] = [];
  for (const s of sections) {
    const last = byClass[byClass.length - 1];
    if (last && last.id === s.classLevelId) last.sections.push(s);
    else byClass.push({ id: s.classLevelId, name: s.className, sections: [s] });
  }
  const chosenClass = sections.find((s) => chosen.includes(s.id))?.classLevelId;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = name.trim().replace(/\s+/g, " ");
    setField(null);
    action.run(
      async () => {
        const result = await createGroup(school, { sessionId: session.id, subjectId, name, sectionIds: chosen });
        if (!result.ok && (result.field === "subject" || result.field === "name" || result.field === "sections")) {
          const at = result.field;
          setField(at);
          const refs = { subject: subjectRef, name: nameRef, sections: sectionsRef } as const;
          setTimeout(() => refs[at].current?.focus(), 0);
        }
        return result;
      },
      {
        onDone: () => {
          setSubjectId("");
          setName("");
          setChosen([]);
          onMade(words.made(typed));
          subjectRef.current?.focus();
        },
      },
    );
  }

  const errorFor = (at: Field) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-4">
      <h3 className="text-[18px] font-medium leading-[1.4] text-text">{words.makeHeading}</h3>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <SelectField
          ref={subjectRef}
          id={`${idBase}-subject`}
          label={words.fields.subject}
          value={subjectId}
          onChange={(e) => {
            if (!action.pending) setSubjectId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("subject")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[14rem]"
        >
          <option value="">{words.fields.chooseSubject}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <TextField
          ref={nameRef}
          id={`${idBase}-name`}
          label={words.fields.name}
          hint={words.fields.nameHint}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("name")}
          width={WIDTH.wide}
          frameClassName="w-full sm:w-auto sm:min-w-[20rem]"
        />
      </div>
      <fieldset
        ref={sectionsRef}
        tabIndex={-1}
        aria-describedby={`${idBase}-sections-hint${errorFor("sections") ? ` ${idBase}-sections-error` : ""}`}
        aria-invalid={errorFor("sections") ? true : undefined}
        className="min-w-0 focus:outline-none"
      >
        <legend className="text-[15px] font-medium text-text">{words.fields.sections}</legend>
        <p id={`${idBase}-sections-hint`} className="mt-1 text-[15px] leading-[1.5] text-muted">
          {words.fields.sectionsHint}
        </p>
        <div className="mt-2 flex flex-col gap-3">
          {byClass.map((c) => {
            const off = chosenClass !== undefined && chosenClass !== c.id;
            return (
              <div key={c.id} className="flex flex-wrap items-center gap-2">
                <span className={`w-full text-[15px] font-medium sm:w-28 ${off ? "text-muted" : "text-text"}`}>{c.name}</span>
                {c.sections.map((s) => {
                  const on = chosen.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-3 py-2 text-[15px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
                        on
                          ? "cursor-pointer border-text bg-text text-bg"
                          : off
                            ? "cursor-not-allowed border-muted/40 bg-bg text-muted"
                            : "cursor-pointer border-edge bg-bg text-text hover:border-muted"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={off}
                        onChange={() => toggle(s.id)}
                        className="h-4 w-4 accent-primary"
                      />
                      {s.label}
                    </label>
                  );
                })}
              </div>
            );
          })}
        </div>
        {errorFor("sections") ? (
          <p id={`${idBase}-sections-error`} className="mt-1.5 text-[15px] text-primary-hover">
            {errorFor("sections")}
          </p>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.making : words.make}
        </PrimaryButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}
