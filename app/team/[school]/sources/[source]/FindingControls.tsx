"use client";

/**
 * What a member of the Rahat team does with one finding Rahat read in a file
 * of a school's case (docs/adapting-plan.md, section 5.2, step 3; pull
 * request A5): "Correct" opens the sentence and its kind to change, saved
 * with Rahat's own words kept beside them; "Strike out" marks a wrong one,
 * kept and put back with one press. The database stamps who did each
 * (app/actions/case-findings.ts). Striking out asks nothing first, because
 * putting back is as quick and a long handbook has many findings.
 */

import { useState } from "react";
import { correctCaseFinding, markCaseFinding, type FindingField } from "@/app/actions/case-findings";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField, TextAreaField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { FINDING_KINDS, SENTENCE_MAX } from "@/lib/adapting/case-findings";
import { READ_COPY } from "../../reading-copy";
import { useCaseAction } from "../../useCaseAction";

const words = READ_COPY.findings;

export default function FindingControls({ slug, finding }: { slug: string; finding: { id: string; number: number; sentence: string; kindKey: string; struck: boolean } }) {
  const [editing, setEditing] = useState(false);
  const [sentence, setSentence] = useState(finding.sentence);
  const [kind, setKind] = useState(finding.kindKey);
  const { pending, at, rest, any, run } = useCaseAction<FindingField>();
  const mark = (struck: boolean) => run(() => markCaseFinding(slug, { findingId: finding.id, struck }));

  if (finding.struck) {
    return (
      <div className="mt-2">
        <TextButton type="button" busy={pending} aria-label={words.putBackAria(finding.sentence)} onClick={() => mark(false)}>
          {words.putBack}
        </TextButton>
        {any ? (
          <p role="alert" className="text-[15px] text-primary-hover">
            {any}
          </p>
        ) : null}
      </div>
    );
  }

  if (editing) {
    const field = `finding-${finding.id}`;
    return (
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          run(() => correctCaseFinding(slug, { findingId: finding.id, sentence, kind }), { onDone: () => setEditing(false) });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !pending) setEditing(false);
        }}
        className="mt-3 flex max-w-[56rem] flex-col gap-4 rounded-md border border-edge bg-bg p-3 sm:p-4"
      >
        <TextAreaField
          id={`${field}-sentence`}
          label={words.sentence}
          value={sentence}
          onChange={(e) => setSentence(e.target.value)}
          error={at("sentence")}
          maxLength={SENTENCE_MAX}
          rows={3}
          readOnly={pending}
          autoFocus
          width="w-full"
        />
        <SelectField id={`${field}-kind`} label={words.kind} value={kind} onChange={(e) => setKind(e.target.value)} error={at("kind")} width={WIDTH.wide}>
          {FINDING_KINDS.map((k) => (
            <option key={k} value={k}>
              {words.kinds[k]}
            </option>
          ))}
        </SelectField>
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton type="submit" busy={pending}>
            {pending ? words.saving : words.save}
          </PrimaryButton>
          <SecondaryButton
            type="button"
            busy={pending}
            onClick={() => {
              setEditing(false);
              setSentence(finding.sentence);
              setKind(finding.kindKey);
            }}
          >
            {words.cancel}
          </SecondaryButton>
        </div>
        {rest ? (
          <p role="alert" className="text-[15px] text-primary-hover">
            {rest}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <TextButton
          type="button"
          busy={pending}
          aria-label={words.correctAria(finding.number)}
          onClick={() => {
            // Opened on what is saved now, which a redraw may have changed since the page first drew this.
            setSentence(finding.sentence);
            setKind(finding.kindKey);
            setEditing(true);
          }}
        >
          {words.correct}
        </TextButton>
        <TextButton type="button" busy={pending} aria-label={words.strikeAria(finding.number)} onClick={() => mark(true)}>
          {pending ? words.striking : words.strike}
        </TextButton>
      </div>
      {any ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {any}
        </p>
      ) : null}
    </div>
  );
}
