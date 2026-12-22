"use client";

/**
 * "Read again", under a staff list's or a student
 * list's reading in a school's case file (docs/adapting-plan.md, section
 * 5.2, step 2; pull request A4): what each column holds, the row the
 * headings are on, the kind of account a post title is placed under, which
 * Class words Rahat could not read are (one of Class I to XII, a Class of
 * the school's own, a Class with its Section, or no Class at all), the
 * admission day of children whose row gives none, and the Class a whole
 * sheet is for. The list is read again with them; the new reading is kept
 * and this one set aside (app/actions/case-reading.ts). Nothing at the
 * school changes.
 */

import { useState } from "react";
import { readCaseSource, type ReadField } from "@/app/actions/case-reading";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { CLASS_WORDS } from "@/lib/settings/registry";
import type { ClassChoice } from "@/lib/adapting/student-list";
import { READ_COPY } from "../../reading-copy";
import type { ListAnswersView } from "../../reading-view";
import { useCaseAction } from "../../useCaseAction";

const words = READ_COPY.lists;
const ask = READ_COPY.ask;

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
/** The levels a Class of the school's own is placed at before Class I, as lib/school/usual-classes.ts numbers them. */
const LEVELS = ["-3", "-2", "-1", "0"];
const PLACEMENTS = Object.keys(READ_COPY.placements) as (keyof typeof READ_COPY.placements)[];
/** The fields shown with their own refusal beside them; any other refusal is said under the button. */
const OWN_FIELDS: readonly string[] = ["headingsRow", "admittedOn", "under", "classWord"];

/** One answer for a Class's words, as the form holds it while it is typed. */
type ClassForm = { key: string; words: string; rows: number; kind: string; level: string; shortName: string; classWords: string; section: string };

function formOf(entry: { key: string; words: string; rows: number; choice: ClassChoice | null }): ClassForm {
  const c = entry.choice;
  const base = { key: entry.key, words: entry.words, rows: entry.rows, kind: "", level: "", shortName: "", classWords: "", section: "" };
  if (!c) return base;
  if (c.kind === "numbered") return { ...base, kind: `n${c.level}` };
  if (c.kind === "named") return { ...base, kind: "named", level: c.level === null ? "" : String(c.level), shortName: c.shortName ?? "" };
  if (c.kind === "withSection") return { ...base, kind: "withSection", classWords: c.classWords, section: c.section ?? "" };
  return { ...base, kind: "none" };
}

/** The answer a filled row of the form gives, as the action takes it; null where none is chosen. */
function choiceOf(f: ClassForm): ClassChoice | null {
  if (f.kind.startsWith("n") && f.kind !== "named" && f.kind !== "none") return { kind: "numbered", level: Number(f.kind.slice(1)) };
  if (f.kind === "named") return { kind: "named", level: f.level === "" ? null : Number(f.level), ...(f.shortName.trim() ? { shortName: f.shortName } : {}) };
  if (f.kind === "withSection") return { kind: "withSection", classWords: f.classWords, section: f.section.trim() ? f.section : null };
  if (f.kind === "none") return { kind: "none" };
  return null;
}

export default function ListAnswers({ slug, sourceId, answers }: { slug: string; sourceId: string; answers: ListAnswersView }) {
  const [headingsRow, setHeadingsRow] = useState(answers.headingsRow === null ? "" : String(answers.headingsRow));
  const [roles, setRoles] = useState<string[]>(answers.columns.map((c) => c.role));
  const [kinds, setKinds] = useState<string[]>(answers.reader === "staff_list" ? answers.posts.map((p) => p.chosen ?? "") : []);
  const [classes, setClasses] = useState<ClassForm[]>(answers.reader === "student_list" ? answers.classes.map(formOf) : []);
  const [admittedOn, setAdmittedOn] = useState(answers.reader === "student_list" ? (answers.admittedOn ?? "") : "");
  const [under, setUnder] = useState(answers.reader === "student_list" ? (answers.under ?? "") : "");
  const [classWord, setClassWord] = useState(answers.reader === "student_list" ? (answers.classWord ?? "") : "");
  const { pending, at, refusal, run } = useCaseAction<ReadField>();
  // The column choices are the read row's: with another row named, Rahat
  // reads that row's columns afresh rather than lay these over it.
  const sameRow = headingsRow.trim() === "" || Number(headingsRow.trim()) === answers.readRow;
  const elsewhere = refusal && !OWN_FIELDS.includes(refusal.field ?? "") ? refusal.message : null;

  const roleNames = (answers.reader === "staff_list" ? READ_COPY.staffColumns : READ_COPY.studentColumns) as Record<string, string>;
  const setClass = (i: number, change: Partial<ClassForm>) => setClasses((now) => now.map((f, j) => (j === i ? { ...f, ...change } : f)));

  function submit() {
    const common = { sourceId, reader: answers.reader, headingsRow, ...(sameRow ? { listColumns: roles } : {}) };
    if (answers.reader === "staff_list") {
      const postKinds = answers.posts.map((p, i) => ({ key: p.key, kind: kinds[i] ?? "" })).filter((k) => k.kind !== "");
      return readCaseSource(slug, { ...common, postKinds });
    }
    const classAnswers = classes.flatMap((f) => {
      const choice = choiceOf(f);
      return choice ? [{ key: f.key, words: f.words, choice }] : [];
    });
    return readCaseSource(slug, {
      ...common,
      sessionName: answers.session.name,
      sessionStartsOn: answers.session.startsOn,
      sessionEndsOn: answers.session.endsOn,
      admittedOn,
      classAnswers,
      under,
      classWord,
    });
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        run(submit, { doneMessage: ask.done });
      }}
      className="mt-8 border-t border-border pt-6"
    >
      <h4 className="text-[18px] font-semibold text-text">{words.title}</h4>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.lead}</p>

      {answers.reader === "student_list" ? (
        <div className="mt-5 grid gap-x-6 gap-y-4 lg:grid-cols-3">
          <TextField id="list-admitted-on" label={ask.admittedOn} hint={ask.admittedOnHint} optional={ask.optional} type="date" value={admittedOn} onChange={(e) => setAdmittedOn(e.target.value)} error={at("admittedOn")} readOnly={pending} width={WIDTH.date} />
          <TextField id="list-under" label={words.under} hint={words.underHint} optional={ask.optional} value={under} onChange={(e) => setUnder(e.target.value)} error={at("under")} maxLength={40} readOnly={pending} autoComplete="off" width={WIDTH.short} />
          <SelectField id="list-class-word" label={words.classWord} hint={words.classWordHint} value={classWord} onChange={(e) => setClassWord(e.target.value)} error={at("classWord")} width={WIDTH.short}>
            <option value="">{words.classWordAsList}</option>
            {CLASS_WORDS.map((word) => (
              <option key={word} value={word}>
                {word}
              </option>
            ))}
          </SelectField>
        </div>
      ) : null}

      <div className="mt-5">
        <TextField
          id="list-headings-row"
          label={ask.headingsRow}
          hint={`${ask.headingsRowHint} Rahat read them on row ${answers.readRow}.`}
          optional={ask.optional}
          inputMode="numeric"
          value={headingsRow}
          onChange={(e) => setHeadingsRow(e.target.value)}
          error={at("headingsRow")}
          maxLength={3}
          readOnly={pending}
          autoComplete="off"
          width={WIDTH.number}
        />
      </div>

      <fieldset className="mt-6">
        <legend className="text-[15px] font-semibold uppercase tracking-wide text-muted">{words.columns}</legend>
        {sameRow ? null : <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.columnsAfresh}</p>}
        <div className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 min-[1800px]:grid-cols-3">
          {answers.columns.map((c, i) => (
            <SelectField
              key={i}
              id={`list-column-${i}`}
              label={words.holds(c.letter, c.heading)}
              value={roles[i]}
              onChange={(e) => setRoles((now) => now.map((r, j) => (j === i ? e.target.value : r)))}
              width="w-full"
            >
              {Object.entries(roleNames).map(([role, name]) => (
                <option key={role} value={role}>
                  {name}
                </option>
              ))}
            </SelectField>
          ))}
        </div>
      </fieldset>

      {answers.reader === "staff_list" && answers.posts.length > 0 ? (
        <fieldset className="mt-6">
          <legend className="text-[15px] font-semibold uppercase tracking-wide text-muted">{words.posts}</legend>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.postsLead}</p>
          <div className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 min-[1800px]:grid-cols-3">
            {answers.posts.map((p, i) => (
              <SelectField key={p.key} id={`list-post-${i}`} label={words.postAs(p.post, p.rows)} value={kinds[i] ?? ""} onChange={(e) => setKinds((now) => now.map((k, j) => (j === i ? e.target.value : k)))} width="w-full">
                <option value="">{p.reads ? `${words.asRahatReads}: ${p.reads}` : ask.choose}</option>
                {PLACEMENTS.map((kind) => (
                  <option key={kind} value={kind}>
                    {READ_COPY.placements[kind]}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
        </fieldset>
      ) : null}

      {answers.reader === "student_list" && classes.length > 0 ? (
        <fieldset className="mt-6">
          <legend className="text-[15px] font-semibold uppercase tracking-wide text-muted">{words.classes}</legend>
          <p className="mt-2 max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.classesLead}</p>
          <ul className="mt-3 flex flex-col gap-5">
            {classes.map((f, i) => (
              <li key={f.key} className="grid gap-x-6 gap-y-3 border-b border-border pb-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <SelectField id={`list-class-${i}`} label={`${words.classAs(f.words, f.rows)} ${words.answer}`} value={f.kind} onChange={(e) => setClass(i, { kind: e.target.value })} width="w-full">
                  <option value="">{ask.choose}</option>
                  {ROMAN.map((n, level) => (
                    <option key={n} value={`n${level + 1}`}>
                      {words.answers.numbered(n)}
                    </option>
                  ))}
                  <option value="named">{words.answers.named}</option>
                  <option value="withSection">{words.answers.withSection}</option>
                  <option value="none">{words.answers.none}</option>
                </SelectField>
                {f.kind === "named" ? (
                  <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <SelectField id={`list-class-${i}-level`} label={words.level} hint={words.levelHint} value={f.level} onChange={(e) => setClass(i, { level: e.target.value })} width="w-full">
                      <option value="">{words.levels.none}</option>
                      {LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {words.levels[level]}
                        </option>
                      ))}
                    </SelectField>
                    <TextField id={`list-class-${i}-short`} label={words.shortName} hint={words.shortNameHint} optional={ask.optional} value={f.shortName} onChange={(e) => setClass(i, { shortName: e.target.value })} maxLength={12} readOnly={pending} autoComplete="off" width="w-full" />
                  </div>
                ) : f.kind === "withSection" ? (
                  <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <TextField id={`list-class-${i}-words`} label={words.classWords} hint={words.classWordsHint} value={f.classWords} onChange={(e) => setClass(i, { classWords: e.target.value })} maxLength={80} readOnly={pending} autoComplete="off" width="w-full" />
                    <TextField id={`list-class-${i}-section`} label={words.section} hint={words.sectionHint} optional={ask.optional} value={f.section} onChange={(e) => setClass(i, { section: e.target.value })} maxLength={40} readOnly={pending} autoComplete="off" width="w-full" />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </fieldset>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <SecondaryButton type="submit" busy={pending}>
          {pending ? ask.busy : words.submit}
        </SecondaryButton>
        {pending ? (
          <p role="status" className="text-[15px] text-muted">
            {ask.reading}
          </p>
        ) : null}
      </div>
      {elsewhere ? (
        <p role="alert" className="mt-2 text-[15px] text-primary-hover">
          {elsewhere}
        </p>
      ) : null}
    </form>
  );
}
