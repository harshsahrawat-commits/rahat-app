"use client";

/**
 * The grades one stage's report card prints beside each subject's marks
 * (#512), in a panel beside the card: CBSE's eight until the admin changes
 * them (the owner's answer 4a of 3 November 2026), then the school's own,
 * since schools grade differently and the school says how in its onboarding
 * week (audit F-122, 5 December 2026).
 *
 * The panel lists the grades with the marks each covers. Change opens them
 * as rows to edit: a grade and the lowest whole percentage that earns it,
 * highest first, the last from 0. Add grade and Remove change the rows, CBSE
 * grades fills in CBSE's eight, and Save sends them to
 * app/actions/setup-documents.ts (saveGradeBands), checked first as the
 * database checks them (lib/documents/grade-bands.ts), so the row at fault
 * is named before anything is sent. A card issued before keeps its grades.
 */

import { useState } from "react";
import { saveGradeBands } from "@/app/actions/setup-documents";
import { CBSE_BANDS, type GradeBand } from "@/lib/documents/card-marks";
import { checkGradeBands, GRADE_LIMITS } from "@/lib/documents/grade-bands";
import type { HpcStage } from "@/lib/documents/hpc";
import { PrimaryButton, SecondaryButton, TextButton } from "../../../ui/buttons";
import { useSetupAction } from "../../../ui/useSetupAction";
import { documentsCopy } from "../../copy";

const INPUT =
  "bg-bg text-text border border-edge rounded-md px-3 py-2 text-[16px] min-h-[44px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 read-only:opacity-80";

/** A row as typed: the percentage stays text until it is checked. */
type Row = { key: number; grade: string; from: string };

let nextKey = 0;
const rowsOf = (bands: readonly GradeBand[]): Row[] => bands.map((b) => ({ key: nextKey++, grade: b.grade, from: String(b.from) }));

type Props = {
  school: string;
  stage: HpcStage;
  bands: readonly GradeBand[];
  /** Whether these are the school's own grades, or CBSE's. */
  own: boolean;
  /** Whether the card shown has a Grade place to print them in. */
  printed: boolean;
};

export default function GradeBands({ school, stage, bands, own, printed }: Props) {
  const words = documentsCopy().cards.grades;
  const action = useSetupAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function change(key: number, part: "grade" | "from", value: string) {
    setRows((now) => now!.map((r) => (r.key === key ? { ...r, [part]: value } : r)));
  }

  function save() {
    const checked = checkGradeBands(rows!.map((r) => ({ grade: r.grade, from: r.from })));
    if (!checked.ok) {
      setProblem(words.errors.problem(checked.problem, checked.row));
      return;
    }
    setProblem(null);
    action.run(() => saveGradeBands(school, { stage, bands: checked.bands }), { doneMessage: words.saved, onDone: () => setRows(null) });
  }

  if (rows === null) {
    // Each grade covers the marks from its own start up to the start of the one above, less one.
    const ranges = bands.map((b, i) => ({ grade: b.grade, from: b.from, to: i === 0 ? 100 : bands[i - 1]!.from - 1 }));
    return (
      <div className="mt-2 flex flex-col items-start gap-3">
        <p className="text-[15px] leading-[1.5] text-muted">{own ? words.own : words.cbse}</p>
        <table className="w-full text-left text-[15px]">
          <thead>
            <tr className="border-b border-divider text-muted">
              <th scope="col" className="py-1 pr-3 font-medium">
                {words.grade}
              </th>
              <th scope="col" className="py-1 font-medium">
                {words.marks}
              </th>
            </tr>
          </thead>
          <tbody>
            {ranges.map((r) => (
              <tr key={r.grade} className="border-b border-divider last:border-b-0">
                <td className="py-1 pr-3 font-medium text-text">{r.grade}</td>
                <td className="py-1 text-text">{words.range(r.from, r.to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {printed ? null : <p className="text-[15px] leading-[1.5] text-text">{words.noPlace}</p>}
        <SecondaryButton
          type="button"
          onClick={() => {
            setProblem(null);
            setRows(rowsOf(bands));
          }}
        >
          {words.change}
        </SecondaryButton>
        <p className="text-[14px] leading-[1.45] text-muted">{words.kept}</p>
        {action.done ? (
          <p role="status" className="text-[15px] text-text">
            {action.done}
          </p>
        ) : null}
      </div>
    );
  }

  const error = problem ?? action.error;
  return (
    <div className="mt-2 flex flex-col items-start gap-3">
      <p id={`grades-hint-${stage}`} className="text-[15px] leading-[1.5] text-muted">
        {words.hint}
      </p>
      <div className="grid w-full grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-x-2 gap-y-2">
        <span className="text-[14px] font-medium text-muted">{words.grade}</span>
        <span className="text-[14px] font-medium text-muted">{words.from}</span>
        <span />
        {rows.map((r, i) => (
          <div key={r.key} className="contents">
            <input
              className={`${INPUT} w-full`}
              value={r.grade}
              maxLength={GRADE_LIMITS.length}
              readOnly={action.pending}
              aria-label={words.rowGrade(i + 1)}
              aria-describedby={`grades-hint-${stage}`}
              onChange={(e) => change(r.key, "grade", e.target.value)}
            />
            <input
              className={`${INPUT} w-full`}
              value={r.from}
              inputMode="numeric"
              maxLength={3}
              readOnly={action.pending}
              aria-label={words.rowFrom(i + 1)}
              onChange={(e) => change(r.key, "from", e.target.value)}
            />
            {/* delete-confirm-allow: drops a row of the form; nothing changes until Save. */}
            <TextButton
              type="button"
              aria-label={`${words.remove}, ${words.rowGrade(i + 1)}`}
              disabled={action.pending || rows.length <= GRADE_LIMITS.fewest}
              onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
            >
              {words.remove}
            </TextButton>
          </div>
        ))}
      </div>
      {rows.length < GRADE_LIMITS.most ? (
        <TextButton type="button" disabled={action.pending} onClick={() => setRows([...rows, { key: nextKey++, grade: "", from: "" }])}>
          {words.add}
        </TextButton>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="button" busy={action.pending} onClick={save}>
          {action.pending ? words.saving : words.save}
        </PrimaryButton>
        <SecondaryButton
          type="button"
          disabled={action.pending}
          onClick={() => {
            setProblem(null);
            setRows(null);
          }}
        >
          {words.cancel}
        </SecondaryButton>
      </div>
      <TextButton type="button" disabled={action.pending} onClick={() => setRows(rowsOf(CBSE_BANDS))}>
        {words.cbseFill}
      </TextButton>
      <p className="text-[14px] leading-[1.45] text-muted">{words.cbseFillHint}</p>
      {error ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}
