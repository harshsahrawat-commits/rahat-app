"use client";

/**
 * "Read this file", on a document or a photo of a school's case file
 * (docs/adapting-plan.md, section 5.2, step 1; pull request A3): the member
 * of the Rahat team says what the file is, and Rahat reads it the way School
 * set-up does (app/actions/case-reading.ts). Only the readers that take this
 * kind of file are offered. A year planner asks for the session its dates
 * fall in, and one of the school's other documents for its kind; a student
 * list asks for the session its children are in now, and may be told the
 * admission day of children whose row gives none; a staff list or a
 * student list may be told the row its headings are on (A4). The reading
 * can take a minute or two; what Rahat made of it then shows above, kept as
 * proposed set-up, and nothing at the school changes.
 */

import { useState } from "react";
import { readCaseSource, type ReadField } from "@/app/actions/case-reading";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { READER_KIND, SESSION_NAME_MAX, type CaseReader } from "@/lib/adapting/case-reading";
import { SCHOOL_DOCUMENT_KINDS } from "@/lib/documents/school-documents";
import { READ_COPY } from "../../reading-copy";
import type { ReaderChoice } from "../../reading-view";
import { useCaseAction } from "../../useCaseAction";

const words = READ_COPY.ask;

export default function ReadFile({ slug, sourceId, choices, replaces }: { slug: string; sourceId: string; choices: readonly ReaderChoice[]; replaces: readonly string[] }) {
  const [reader, setReader] = useState<CaseReader | "">(choices.length === 1 ? choices[0]!.reader : "");
  const [sessionName, setSessionName] = useState("");
  const [sessionStartsOn, setSessionStartsOn] = useState("");
  const [sessionEndsOn, setSessionEndsOn] = useState("");
  const [documentKind, setDocumentKind] = useState("");
  const [headingsRow, setHeadingsRow] = useState("");
  const [admittedOn, setAdmittedOn] = useState("");
  const { pending, at, rest, done, run, clear } = useCaseAction<ReadField>();
  const chosen = choices.find((c) => c.reader === reader) ?? null;
  const blocked = chosen?.blocked ?? null;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || blocked) return;
        const list = reader === "staff_list" || reader === "student_list";
        run(() => readCaseSource(slug, { sourceId, reader, sessionName, sessionStartsOn, sessionEndsOn, documentKind, ...(list ? { headingsRow, admittedOn } : {}) }), { doneMessage: words.done });
      }}
      className="flex flex-col gap-4"
    >
      <SelectField
        id="read-as"
        label={words.reader}
        value={reader}
        onChange={(e) => {
          setReader(e.target.value as CaseReader | "");
          clear();
        }}
        error={blocked ?? at("reader")}
        width={WIDTH.wide}
      >
        <option value="">{words.choose}</option>
        {choices.map((c) => (
          <option key={c.reader} value={c.reader}>
            {c.label}
          </option>
        ))}
      </SelectField>
      {reader === "planner" || reader === "student_list" ? (
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <TextField
            id="read-session"
            label={words.sessionName}
            hint={reader === "planner" ? words.sessionNameHint : words.listSessionHint}
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            error={at("sessionName")}
            maxLength={SESSION_NAME_MAX}
            readOnly={pending}
            autoComplete="off"
            width="w-full"
          />
          <TextField id="read-session-start" label={words.sessionStartsOn} type="date" value={sessionStartsOn} onChange={(e) => setSessionStartsOn(e.target.value)} error={at("sessionStartsOn")} readOnly={pending} width={WIDTH.date} />
          <TextField id="read-session-end" label={words.sessionEndsOn} type="date" value={sessionEndsOn} onChange={(e) => setSessionEndsOn(e.target.value)} error={at("sessionEndsOn")} readOnly={pending} width={WIDTH.date} />
        </div>
      ) : null}
      {reader === "document" ? (
        <SelectField id="read-kind" label={words.documentKind} value={documentKind} onChange={(e) => setDocumentKind(e.target.value)} error={at("documentKind")} width={WIDTH.name}>
          <option value="">{words.choose}</option>
          {SCHOOL_DOCUMENT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {words.documentKinds[kind]}
            </option>
          ))}
        </SelectField>
      ) : null}
      {reader === "student_list" ? (
        <TextField id="read-admitted-on" label={words.admittedOn} hint={words.admittedOnHint} optional={words.optional} type="date" value={admittedOn} onChange={(e) => setAdmittedOn(e.target.value)} error={at("admittedOn")} readOnly={pending} width={WIDTH.date} />
      ) : null}
      {reader === "staff_list" || reader === "student_list" ? (
        <TextField
          id="read-headings-row"
          label={words.headingsRow}
          hint={words.headingsRowHint}
          optional={words.optional}
          inputMode="numeric"
          value={headingsRow}
          onChange={(e) => setHeadingsRow(e.target.value)}
          error={at("headingsRow")}
          maxLength={3}
          readOnly={pending}
          autoComplete="off"
          width={WIDTH.number}
        />
      ) : null}
      {reader !== "" && replaces.includes(READER_KIND[reader]) ? <p className="text-[15px] leading-[1.5] text-muted">{words.replaces}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={pending || blocked !== null}>
          {words.submit}
        </PrimaryButton>
        {pending ? (
          <p role="status" className="text-[15px] text-muted">
            {words.reading}
          </p>
        ) : done ? (
          <p role="status" className="text-[15px] text-muted">
            {done}
          </p>
        ) : null}
      </div>
      {rest ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {rest}
        </p>
      ) : null}
    </form>
  );
}
