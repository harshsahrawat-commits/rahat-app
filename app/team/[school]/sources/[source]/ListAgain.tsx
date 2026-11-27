"use client";

/**
 * "Read it again your way", under a staff list's or a student list's
 * reading (docs/adapting-plan.md, section 5.2, step 2; pull request A4): the
 * member of the Rahat team changes what a column holds where Rahat read it
 * wrongly, and answers what Rahat asks (where a post belongs; the session,
 * the admission day for rows that give none, and which Class a word names)
 * and reads the list again. The new reading is kept and the old one set
 * aside (app/actions/case-reading.ts). What the form starts with is worked
 * out on the server (list-view.ts), so no reader's code travels to the
 * browser.
 */

import { useState } from "react";
import { readCaseSource, type ReadField } from "@/app/actions/case-reading";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { LIST_COPY } from "../../list-copy";
import type { ListForm } from "../../list-view";
import { READ_COPY } from "../../reading-copy";
import { useCaseAction } from "../../useCaseAction";

const words = LIST_COPY.again;

type Option = { value: string; label: string };
/** A Class's answer as the form holds it: not answered, one of Class I to XII ("n:8"), or a Class of its own. */
type ClassAnswer = { is: string; level: string; shortName: string };

const h5 = "text-[15px] font-semibold text-text";
const grid = "mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 min-[1800px]:grid-cols-3";

export default function ListAgain({
  slug,
  sourceId,
  form,
  sessionNameMax,
  underMax,
  numbered,
  levels,
}: {
  slug: string;
  sourceId: string;
  form: ListForm;
  sessionNameMax: number;
  underMax: number;
  /** Class I to XII. */
  numbered: readonly Option[];
  /** Where a Class of its own can sit. */
  levels: readonly Option[];
}) {
  const [roles, setRoles] = useState<string[]>(form.columns.map((c) => c.role));
  const [posts, setPosts] = useState<Record<string, string>>(form.reader === "staff_list" ? Object.fromEntries(form.posts.map((p) => [p.key, p.answer])) : {});
  const student = form.reader === "student_list" ? form : null;
  const [sessionName, setSessionName] = useState(student?.sessionName ?? "");
  const [sessionStartsOn, setSessionStartsOn] = useState(student?.sessionStartsOn ?? "");
  const [admittedOn, setAdmittedOn] = useState(student?.admittedOn ?? "");
  const [under, setUnder] = useState(student?.under ?? "");
  const [classWord, setClassWord] = useState<string>(student?.classWord ?? "");
  const [classes, setClasses] = useState<Record<string, ClassAnswer>>(
    Object.fromEntries(
      (student?.classes ?? []).map((c) => [
        c.key,
        c.choice === null
          ? { is: "", level: "", shortName: "" }
          : c.choice.kind === "numbered"
            ? { is: `n:${c.choice.level}`, level: "", shortName: "" }
            : { is: "named", level: c.choice.level === null ? "" : String(c.choice.level), shortName: c.choice.shortName ?? "" },
      ]),
    ),
  );
  const { pending, refusal, at, run } = useCaseAction<ReadField>();
  const staffPosts = form.reader === "staff_list" && form.posts.length > 0;
  const classesAsked = student !== null && student.classes.length > 0;
  // A refusal is said beside its field when the form shows that field, and under the button otherwise.
  const shown: ReadField[] = ["columns", ...(student ? (["sessionName", "sessionStartsOn", "admittedOn", "under", "classWord"] as const) : []), ...(classesAsked ? (["classes"] as const) : []), ...(staffPosts ? (["kinds"] as const) : [])];
  const elsewhere = refusal && !(refusal.field && shown.includes(refusal.field)) ? refusal.message : null;

  // The columns travel only when the member chose them: left as Rahat read them, they stay Rahat's reading.
  const columnsChanged = form.columnsYours || roles.some((r, i) => r !== form.columns[i]?.role);
  const setClass = (key: string, change: Partial<ClassAnswer>) => setClasses((now) => ({ ...now, [key]: { ...now[key]!, ...change } }));

  function submit() {
    const columns = columnsChanged ? roles : undefined;
    if (form.reader === "staff_list") {
      const kinds = Object.entries(posts)
        .filter(([, kind]) => kind !== "")
        .map(([key, kind]) => ({ key, kind }));
      run(() => readCaseSource(slug, { sourceId, reader: "staff_list", columns, kinds }));
      return;
    }
    const answered = Object.entries(classes)
      .filter(([, a]) => a.is !== "")
      .map(([key, a]) => ({
        key,
        choice: a.is === "named" ? { kind: "named", level: a.level === "" ? null : Number(a.level), shortName: a.shortName } : { kind: "numbered", level: Number(a.is.slice(2)) },
      }));
    run(() => readCaseSource(slug, { sourceId, reader: "student_list", columns, sessionName, sessionStartsOn, admittedOn, under, classWord, classes: answered }));
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) submit();
      }}
      className="mt-8 border-t border-border pt-6"
    >
      <h4 className="text-[18px] font-semibold text-text">{words.title}</h4>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.lead}</p>

      {student ? (
        <div className={`${grid} mt-5`}>
          <TextField
            id="list-session"
            label={words.session}
            hint={words.sessionHint}
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            error={at("sessionName")}
            maxLength={sessionNameMax}
            readOnly={pending}
            autoComplete="off"
            width="w-full"
          />
          <TextField id="list-session-start" label={words.sessionStartsOn} type="date" value={sessionStartsOn} onChange={(e) => setSessionStartsOn(e.target.value)} error={at("sessionStartsOn")} readOnly={pending} width={WIDTH.date} />
          <TextField
            id="list-admitted-on"
            label={words.admittedOn}
            hint={words.admittedOnHint}
            optional={words.optional}
            type="date"
            value={admittedOn}
            onChange={(e) => setAdmittedOn(e.target.value)}
            error={at("admittedOn")}
            readOnly={pending}
            width={WIDTH.date}
          />
          <TextField
            id="list-under"
            label={words.under}
            hint={words.underHint}
            optional={words.optional}
            value={under}
            onChange={(e) => setUnder(e.target.value)}
            error={at("under")}
            maxLength={underMax}
            readOnly={pending}
            autoComplete="off"
            width="w-full"
          />
          <SelectField id="list-class-word" label={words.classWord} value={classWord} onChange={(e) => setClassWord(e.target.value)} error={at("classWord")} width="w-full">
            <option value="">{words.classWordFromList}</option>
            {student.classWords.map((word) => (
              <option key={word} value={word}>
                {word}
              </option>
            ))}
          </SelectField>
        </div>
      ) : null}

      {student && classesAsked ? (
        <fieldset className="mt-6">
          <legend className={h5}>{words.classesTitle}</legend>
          {at("classes") ? (
            <p role="alert" className="mt-1 text-[15px] text-primary-hover">
              {at("classes")}
            </p>
          ) : null}
          <ul className="mt-3 flex flex-col gap-4">
            {student.classes.map((c, i) => {
              const answer = classes[c.key] ?? { is: "", level: "", shortName: "" };
              return (
                <li key={c.key} className="grid gap-x-6 gap-y-3 sm:grid-cols-2 min-[1800px]:grid-cols-3">
                  <SelectField id={`list-class-${i}`} label={c.label} value={answer.is} onChange={(e) => setClass(c.key, { is: e.target.value })} width="w-full">
                    <option value="">{words.classNotAnswered}</option>
                    {numbered.map((n) => (
                      <option key={n.value} value={`n:${n.value}`}>
                        {n.label}
                      </option>
                    ))}
                    <option value="named">{words.classNamed}</option>
                  </SelectField>
                  {answer.is === "named" ? (
                    <>
                      <SelectField id={`list-class-${i}-level`} label={words.level} value={answer.level} onChange={(e) => setClass(c.key, { level: e.target.value })} width="w-full">
                        {levels.map((l) => (
                          <option key={l.value} value={l.value}>
                            {l.label}
                          </option>
                        ))}
                      </SelectField>
                      <TextField
                        id={`list-class-${i}-short`}
                        label={words.shortName}
                        hint={words.shortNameHint}
                        optional={words.optional}
                        value={answer.shortName}
                        onChange={(e) => setClass(c.key, { shortName: e.target.value })}
                        maxLength={12}
                        readOnly={pending}
                        autoComplete="off"
                        width={WIDTH.short}
                      />
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {form.reader === "staff_list" && staffPosts ? (
        <fieldset className="mt-6">
          <legend className={h5}>{words.postsTitle}</legend>
          <p className="mt-1 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.postsLead}</p>
          {at("kinds") ? (
            <p role="alert" className="mt-1 text-[15px] text-primary-hover">
              {at("kinds")}
            </p>
          ) : null}
          <div className={grid}>
            {form.posts.map((p, i) => (
              <SelectField key={p.key} id={`list-post-${i}`} label={p.label} value={posts[p.key] ?? ""} onChange={(e) => setPosts((now) => ({ ...now, [p.key]: e.target.value }))} width="w-full">
                <option value="">{p.placed}</option>
                {form.placements.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="mt-6">
        <legend className={h5}>{words.columnsTitle}</legend>
        {at("columns") ? (
          <p role="alert" className="mt-1 text-[15px] text-primary-hover">
            {at("columns")}
          </p>
        ) : null}
        <div className={grid}>
          {form.columns.map((c, i) => (
            <SelectField key={i} id={`list-column-${i}`} label={words.column(c.letter, c.heading)} value={roles[i]} onChange={(e) => setRoles((now) => now.map((r, j) => (j === i ? e.target.value : r)))} width="w-full">
              {form.roles.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </SelectField>
          ))}
        </div>
      </fieldset>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <SecondaryButton type="submit" busy={pending}>
          {pending ? READ_COPY.ask.reading : words.submit}
        </SecondaryButton>
      </div>
      {elsewhere ? (
        <p role="alert" className="mt-2 text-[15px] text-primary-hover">
          {elsewhere}
        </p>
      ) : null}
    </form>
  );
}
