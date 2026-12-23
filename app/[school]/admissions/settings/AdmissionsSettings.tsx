"use client";

/**
 * The admissions settings form (docs/admissions.md, step 2): the session's
 * "taking applications" and note for parents, then one row per Class with the
 * state Rahat works out (open, full, waiting list…), its seats and its
 * choices, each changed in place; and a way to fill in Delhi's entry-level
 * ages. Every change goes through app/actions/admissions-settings.ts, which
 * the database checks again; the page redraws with the new states.
 *
 * Keyboard and screen readers (see ../../admin/ui/fields.tsx): a refused
 * field is marked; each outcome is said in a status line.
 */

import { useDeleteConfirm } from "@/components/app/ConfirmDelete";
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  fillDelhiAges,
  removeAgeRule,
  saveAgeRule,
  saveClassSettings,
  saveSessionSettings,
  type AdmissionsField,
  type AdmissionsResult,
} from "@/app/actions/admissions-settings";
import { ageRuleInWords, type ClassState } from "@/lib/admissions/settings";
import { dayInWords } from "@/lib/school/dates";
import type { Terms } from "@/lib/terms";
import { PrimaryButton, SecondaryButton, TextButton } from "../../admin/ui/buttons";
import CheckChip from "../../admin/ui/CheckChip";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../../admin/ui/fields";
import { formatDate } from "@/lib/dates";
import { admissionsSettingsCopy } from "./copy";

export type SessionChoice = { id: string; name: string; current: boolean };

export type ClassRow = {
  id: string;
  name: string;
  level: number | null;
  sections: number;
  capacity: number | null;
  placed: number;
  newChildren: number;
  free: number | null;
  state: ClassState;
  offered: boolean;
  waitingListOnly: boolean;
  transferOnly: boolean;
  seatsOffered: number | null;
  streams: string[];
  age: { referenceDate: string; minMonths: number; maxMonths: number | null; relaxationDays: number } | null;
  /** In the session's published entry-level scheme, which decides it on the QR form until closing (step 14). */
  entry: { formsOpen: string; formsClose: string; closing: string } | null;
};

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const PANEL = "rounded-md border border-border bg-surface p-5 sm:p-6 flex flex-col gap-5 min-w-0";

/** Runs one action at a time, keeping its error, the field at fault and a quiet confirmation. */
function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<AdmissionsField | null>(null);
  const [done, setDone] = useState<string | null>(null);
  function run(steps: () => Promise<AdmissionsResult>, doneMessage?: string, onDone?: () => void) {
    start(async () => {
      setError(null);
      setField(null);
      setDone(null);
      const result = await steps();
      if (!result.ok) {
        setError(result.error);
        setField(result.field ?? null);
        return;
      }
      if (doneMessage) setDone(doneMessage);
      onDone?.();
    });
  }
  return { pending, error, field, done, run };
}

export default function AdmissionsSettings({
  school,
  terms,
  sessions,
  session,
  taking,
  note,
  rows,
}: {
  school: string;
  terms: Terms;
  sessions: SessionChoice[];
  session: { id: string; name: string; referenceDate: string };
  taking: boolean;
  note: string;
  rows: ClassRow[];
}) {
  const copy = admissionsSettingsCopy(terms);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="mt-8 flex flex-col gap-6">
      {sessions.length > 1 ? (
        <nav aria-label={copy.sessionPicker} className="flex flex-wrap gap-2">
          {sessions.map((s) => (
            <Link
              key={s.id}
              href={`/${school}/admissions/settings?session=${s.id}`}
              aria-current={s.id === session.id ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-md border px-4 text-[15px] ${
                s.id === session.id ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
              }`}
            >
              {copy.sessionName(s.name, s.current)}
            </Link>
          ))}
        </nav>
      ) : null}

      <SessionPanel school={school} terms={terms} session={session} taking={taking} note={note} />

      <section aria-labelledby="admissions-classes" className={PANEL}>
        <div className="flex flex-col gap-1">
          <h2 id="admissions-classes" className={H2}>
            {copy.classes.heading}
          </h2>
          <p className="text-[15px] leading-[1.5] text-muted max-w-[70ch]">{copy.classes.intro}</p>
        </div>
        <ul className="divide-y divide-border rounded-md border border-border bg-bg">
          {rows.map((row) => (
            <li key={row.id} className="px-4 py-4 sm:px-5">
              <ClassLine
                row={row}
                terms={terms}
                editing={open === row.id}
                onEdit={() => setOpen(open === row.id ? null : row.id)}
              />
              {open === row.id ? (
                <ClassEditor school={school} terms={terms} session={session} row={row} onClose={() => setOpen(null)} />
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <DelhiAges school={school} terms={terms} session={session} rows={rows} />
    </div>
  );
}

function SessionPanel({
  school,
  terms,
  session,
  taking,
  note,
}: {
  school: string;
  terms: Terms;
  session: { id: string; name: string };
  taking: boolean;
  note: string;
}) {
  const copy = admissionsSettingsCopy(terms).session;
  const [isTaking, setTaking] = useState(taking);
  const [text, setText] = useState(note);
  const action = useAction();
  return (
    <section aria-labelledby="admissions-session" className={PANEL}>
      <h2 id="admissions-session" className={H2}>
        {copy.heading(session.name)}
      </h2>
      <ChoiceGroup
        name="admissions-taking"
        legend={copy.taking}
        hint={copy.takingHint}
        options={[
          { value: "yes", label: copy.takingOn },
          { value: "no", label: copy.takingOff },
        ]}
        value={isTaking ? "yes" : "no"}
        onChange={(v) => setTaking(v === "yes")}
        readOnly={action.pending}
      />
      <TextField
        id="admissions-note"
        label={copy.note}
        hint={copy.noteHint}
        value={text}
        onChange={(e) => setText(e.target.value)}
        error={action.field === "note" ? action.error : null}
        maxLength={300}
        readOnly={action.pending}
        width={WIDTH.wide}
      />
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton
          type="button"
          busy={action.pending}
          onClick={() => action.run(() => saveSessionSettings(school, session.id, { taking: isTaking, note: text }), copy.saved)}
        >
          {copy.save}
        </PrimaryButton>
        <FormMessage error={action.field ? null : action.error} done={action.done} />
      </div>
    </section>
  );
}

function ClassLine({ row, terms, editing, onEdit }: { row: ClassRow; terms: Terms; editing: boolean; onEdit: () => void }) {
  const copy = admissionsSettingsCopy(terms).classes;
  const facts = [
    row.seatsOffered !== null ? copy.newSeats(row.seatsOffered, row.newChildren) : copy.seats(row.sections, row.capacity, row.placed),
    row.free !== null && row.state === "open" ? copy.free(row.free) : null,
    row.transferOnly ? copy.transferOnly : null,
    row.streams.length > 0 ? copy.streams(row.streams) : null,
    row.age ? copy.age(ageRuleInWords(row.age.minMonths, row.age.maxMonths)) : null,
  ].filter(Boolean);
  return (
    <div className="grid gap-3 md:grid-cols-[minmax(10rem,14rem)_minmax(12rem,18rem)_1fr_auto] md:items-center">
      <h3 className="font-heading font-semibold text-[22px] leading-[1.3] text-text">{row.name}</h3>
      <div className="flex flex-col gap-0.5">
        <span
          className={`inline-flex w-fit items-center rounded-md border px-2.5 py-1 text-[15px] ${
            row.state === "open" ? "border-text bg-text text-bg" : "border-edge text-text"
          }`}
        >
          {copy.states[row.state]}
        </span>
        <span className="text-[15px] text-muted">{copy.stateHelp[row.state]}</span>
        {row.entry ? (
          <span className="text-[15px] text-text">
            {copy.entryScheme(formatDate(row.entry.formsOpen), formatDate(row.entry.formsClose), formatDate(row.entry.closing))}
          </span>
        ) : null}
      </div>
      <p className="text-[15px] leading-[1.5] text-muted tabular-nums">{facts.join(" · ")}</p>
      <TextButton type="button" aria-expanded={editing} aria-label={copy.changeLabel(row.name)} onClick={onEdit}>
        {copy.change}
      </TextButton>
    </div>
  );
}

function ClassEditor({
  school,
  terms,
  session,
  row,
  onClose,
}: {
  school: string;
  terms: Terms;
  session: { id: string; referenceDate: string };
  row: ClassRow;
  onClose: () => void;
}) {
  const copy = admissionsSettingsCopy(terms).edit;
  const [offered, setOffered] = useState(row.offered);
  const [waitingList, setWaitingList] = useState(row.waitingListOnly);
  const [transferOnly, setTransferOnly] = useState(row.transferOnly);
  const [seats, setSeats] = useState(row.seatsOffered === null ? "" : String(row.seatsOffered));
  const [streams, setStreams] = useState(row.streams.join(", "));
  const years = (m: number | null | undefined) => (m === null || m === undefined ? "" : String(Math.floor(m / 12)));
  const months = (m: number | null | undefined) => (m === null || m === undefined ? "" : String(m % 12));
  const [fromYears, setFromYears] = useState(years(row.age?.minMonths));
  const [fromMonths, setFromMonths] = useState(months(row.age?.minMonths));
  const [underYears, setUnderYears] = useState(years(row.age?.maxMonths));
  const [underMonths, setUnderMonths] = useState(months(row.age?.maxMonths));
  const [referenceDate, setReferenceDate] = useState(row.age?.referenceDate ?? session.referenceDate);
  const [relaxation, setRelaxation] = useState(String(row.age?.relaxationDays ?? 0));
  const action = useAction();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const showStreams = row.level === 11 || row.streams.length > 0;
  const ageGiven = fromYears.trim() !== "" || fromMonths.trim() !== "";
  const err = (f: AdmissionsField) => (action.field === f ? action.error : null);
  const id = (s: string) => `class-${row.id}-${s}`;

  function save() {
    action.run(
      async () => {
        const saved = await saveClassSettings(school, session.id, row.id, {
          offered,
          waitingListOnly: waitingList,
          transferOnly,
          seatsOffered: seats,
          streams: showStreams ? streams : "",
        });
        if (!saved.ok || !ageGiven) return saved;
        return saveAgeRule(school, session.id, row.id, {
          fromYears,
          fromMonths,
          underYears,
          underMonths,
          referenceDate,
          relaxationDays: relaxation,
        });
      },
      undefined,
      onClose,
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-5 rounded-md border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap gap-2">
        <CheckChip checked={offered} onChange={() => setOffered(!offered)} readOnly={action.pending}>
          {copy.offered}
        </CheckChip>
        <CheckChip checked={waitingList} onChange={() => setWaitingList(!waitingList)} readOnly={action.pending}>
          {copy.waitingList}
        </CheckChip>
        <CheckChip checked={transferOnly} onChange={() => setTransferOnly(!transferOnly)} readOnly={action.pending}>
          {copy.transferOnly}
        </CheckChip>
      </div>
      <ul className="-mt-2 flex flex-col gap-1 text-[15px] leading-[1.5] text-muted max-w-[80ch]">
        <li>
          <span className="text-text">{copy.waitingList}:</span> {copy.waitingListHint}
        </li>
        <li>
          <span className="text-text">{copy.transferOnly}:</span> {copy.transferOnlyHint}
        </li>
      </ul>
      <div className="grid gap-5 lg:grid-cols-2">
        <TextField
          id={id("seats")}
          label={copy.seatsOffered}
          hint={copy.seatsOfferedHint}
          value={seats}
          onChange={(e) => setSeats(e.target.value)}
          error={err("seats")}
          inputMode="numeric"
          readOnly={action.pending}
          width={WIDTH.short}
        />
        {showStreams ? (
          <TextField
            id={id("streams")}
            label={copy.streams}
            hint={copy.streamsHint}
            value={streams}
            onChange={(e) => setStreams(e.target.value)}
            error={err("streams")}
            readOnly={action.pending}
            width={WIDTH.wide}
          />
        ) : null}
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-[15px] font-medium text-text">{copy.ageHeading}</legend>
        <p className="text-[15px] leading-[1.5] text-muted">{copy.ageHint}</p>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
          <div className="flex items-start gap-2">
            <TextField
              id={id("from-years")}
              label={`${copy.ageFrom} (${copy.years})`}
              value={fromYears}
              onChange={(e) => setFromYears(e.target.value)}
              error={err("ageFrom")}
              inputMode="numeric"
              readOnly={action.pending}
              width={WIDTH.number}
            />
            <TextField
              id={id("from-months")}
              label={copy.months}
              value={fromMonths}
              onChange={(e) => setFromMonths(e.target.value)}
              inputMode="numeric"
              readOnly={action.pending}
              width={WIDTH.number}
            />
          </div>
          <div className="flex items-start gap-2">
            <TextField
              id={id("under-years")}
              label={`${copy.ageUnder} (${copy.years})`}
              value={underYears}
              onChange={(e) => setUnderYears(e.target.value)}
              error={err("ageUnder")}
              inputMode="numeric"
              readOnly={action.pending}
              width={WIDTH.number}
            />
            <TextField
              id={id("under-months")}
              label={copy.months}
              value={underMonths}
              onChange={(e) => setUnderMonths(e.target.value)}
              inputMode="numeric"
              readOnly={action.pending}
              width={WIDTH.number}
            />
          </div>
          <TextField
            id={id("reference")}
            type="date"
            label={copy.referenceDate}
            value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)}
            error={err("referenceDate")}
            after={dayInWords(referenceDate)}
            readOnly={action.pending}
            width={WIDTH.date}
          />
          <TextField
            id={id("relax")}
            label={copy.relaxation}
            value={relaxation}
            onChange={(e) => setRelaxation(e.target.value)}
            error={err("relaxation")}
            inputMode="numeric"
            readOnly={action.pending}
            width={WIDTH.number}
          />
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="button" busy={action.pending} onClick={save}>
          {copy.save}
        </PrimaryButton>
        <SecondaryButton type="button" busy={action.pending} onClick={onClose}>
          {copy.cancel}
        </SecondaryButton>
        {row.age ? (
          <TextButton
            type="button"
            busy={action.pending}
            aria-haspopup="dialog"
            onClick={() =>
              askDelete({
                what: copy.removeAgeWhat(row.name),
                onConfirm: () => action.run(() => removeAgeRule(school, session.id, row.id), undefined, onClose),
              })
            }
          >
            {copy.removeAge}
          </TextButton>
        ) : null}
        <FormMessage error={action.field ? null : action.error} />
      </div>
      {deleteDialog}
    </div>
  );
}

/** A first guess at which of the school's Classes Delhi's entry levels are, by name and level. */
function guess(rows: ClassRow[], which: "nursery" | "kg" | "classOne"): string {
  const match =
    which === "classOne"
      ? rows.find((r) => r.level === 1)
      : which === "nursery"
        ? rows.find((r) => /nursery|balvatika\s*1|pre-?nursery/i.test(r.name))
        : rows.find((r) => /\b(u?kg|lkg|kindergarten|balvatika\s*[23])\b/i.test(r.name));
  return match?.id ?? "";
}

function DelhiAges({
  school,
  terms,
  session,
  rows,
}: {
  school: string;
  terms: Terms;
  session: { id: string; referenceDate: string };
  rows: ClassRow[];
}) {
  const copy = admissionsSettingsCopy(terms).delhi;
  const [nursery, setNursery] = useState(() => guess(rows, "nursery"));
  const [kg, setKg] = useState(() => guess(rows, "kg"));
  const [classOne, setClassOne] = useState(() => guess(rows, "classOne"));
  const action = useAction();
  const options = (
    <>
      <option value="">{copy.none}</option>
      {rows.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </>
  );
  return (
    <section aria-labelledby="admissions-delhi" className={PANEL}>
      <div className="flex flex-col gap-1">
        <h2 id="admissions-delhi" className={H2}>
          {copy.heading}
        </h2>
        <p className="text-[15px] leading-[1.5] text-muted max-w-[80ch]">{copy.body}</p>
      </div>
      <div className="grid gap-5 sm:grid-cols-3">
        <SelectField id="delhi-nursery" label={copy.nursery} value={nursery} onChange={(e) => setNursery(e.target.value)} width="w-full">
          {options}
        </SelectField>
        <SelectField id="delhi-kg" label={copy.kg} value={kg} onChange={(e) => setKg(e.target.value)} width="w-full">
          {options}
        </SelectField>
        <SelectField id="delhi-class-one" label={copy.classOne} value={classOne} onChange={(e) => setClassOne(e.target.value)} width="w-full">
          {options}
        </SelectField>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <SecondaryButton
          type="button"
          busy={action.pending}
          onClick={() =>
            action.run(
              () => fillDelhiAges(school, session.id, { nurseryId: nursery, kgId: kg, classOneId: classOne, referenceDate: session.referenceDate }),
              copy.applied,
            )
          }
        >
          {copy.apply}
        </SecondaryButton>
        <FormMessage error={action.error} done={action.done} />
      </div>
    </section>
  );
}
