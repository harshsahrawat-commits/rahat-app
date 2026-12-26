"use client";

/**
 * The Rahat team's answer to one Fit my school request (docs/fit-my-school.md):
 * Question, Planned, Not possible or Ready, with a message the school's admin
 * reads on Fit my school. Goes through app/actions/fit-team.ts, which asks
 * the database again whether the person is on the team; no answer changes a
 * setting.
 */

import { useState } from "react";
import { answerFitRequestAsTeam, type FitTeamField } from "@/app/actions/fit-team";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { TEAM_ANSWERS, type TeamAnswer } from "@/lib/fit/rules";
import { FIT_MAX } from "@/lib/fit/words";
import { useCaseAction } from "./[school]/useCaseAction";
import { FIT_TEAM_COPY } from "./fit-view";

const w = FIT_TEAM_COPY;

export function FitAnswerForm({ requestId }: { requestId: string }) {
  const [kind, setKind] = useState<TeamAnswer | "">("");
  const [words, setWords] = useState("");
  const { pending, at, rest, done, run } = useCaseAction<FitTeamField>();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        run(() => answerFitRequestAsTeam({ requestId, kind, words }), {
          doneMessage: w.form.sent,
          onDone: () => {
            setKind("");
            setWords("");
          },
        });
      }}
      className="mt-4 space-y-4"
    >
      <ChoiceGroup
        name={`fit-answer-${requestId}`}
        legend={w.form.legend}
        options={TEAM_ANSWERS.map((a) => ({ value: a, label: w.answers[a] }))}
        value={kind}
        onChange={(v) => setKind(v as TeamAnswer)}
        readOnly={pending}
      >
        {at("kind") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {at("kind")}
          </p>
        ) : null}
      </ChoiceGroup>
      <TextAreaField
        id={`fit-words-${requestId}`}
        label={w.form.label}
        hint={kind === "" ? undefined : w.hints[kind]}
        value={words}
        onChange={(e) => setWords(e.target.value)}
        maxLength={FIT_MAX}
        rows={3}
        error={at("words")}
        disabled={pending}
      />
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? w.form.sending : w.form.send}
        </PrimaryButton>
        <FormMessage error={rest} done={done} />
      </div>
    </form>
  );
}
