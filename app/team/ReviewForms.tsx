"use client";

/**
 * The Rahat team's hand on one review of Feedback and ideas
 * (docs/adapting-plan.md, section 5.8, F2): the answer for a group, the
 * GitHub issue a group the team chose to build became, and placing a piece in
 * a group or taking it out. Every change goes through
 * app/actions/feedback-review.ts, which asks the database again whether the
 * person is on the team.
 */

import { useState } from "react";
import { answerFeedbackGroup, keepFeedbackIssue, placeFeedbackPiece, type ReviewField } from "@/app/actions/feedback-review";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextField } from "@/app/[school]/admin/ui/fields";
import { useCaseAction } from "./[school]/useCaseAction";
import { ANSWERS, REVIEW_COPY, type GroupAnswer } from "./review-copy";

const w = REVIEW_COPY;

/** The team's answer for one group, with the school for "build it for one school". */
export function GroupAnswerForm({
  groupId,
  answer,
  schoolId,
  schools,
}: {
  groupId: string;
  answer: GroupAnswer | null;
  schoolId: string | null;
  schools: readonly { id: string; name: string }[];
}) {
  const [chosen, setChosen] = useState<GroupAnswer | "">(answer ?? "");
  const [school, setSchool] = useState(schoolId ?? (schools.length === 1 ? schools[0]!.id : ""));
  const { pending, at, rest, done, run } = useCaseAction<ReviewField>();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        run(() => answerFeedbackGroup({ groupId, answer: chosen === "" ? null : chosen, schoolId: chosen === "build_for_this_school" ? school : null }), {
          doneMessage: w.answer.saved,
        });
      }}
      className="flex flex-wrap items-end gap-x-4 gap-y-3"
    >
      <SelectField
        id={`answer-${groupId}`}
        label={w.answer.label}
        value={chosen}
        onChange={(e) => setChosen(e.target.value as GroupAnswer | "")}
        error={at("answer")}
        disabled={pending}
      >
        <option value="">{w.answer.none}</option>
        {ANSWERS.map((a) => (
          <option key={a} value={a}>
            {w.answers[a]}
          </option>
        ))}
      </SelectField>
      {chosen === "build_for_this_school" ? (
        <SelectField id={`school-${groupId}`} label={w.answer.school} value={school} onChange={(e) => setSchool(e.target.value)} error={at("school")} disabled={pending}>
          <option value="">{w.answer.chooseSchool}</option>
          {schools.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {sc.name}
            </option>
          ))}
        </SelectField>
      ) : null}
      <PrimaryButton type="submit" busy={pending}>
        {pending ? w.answer.saving : w.answer.save}
      </PrimaryButton>
      <div className="basis-full">
        <FormMessage error={rest} done={done} />
      </div>
    </form>
  );
}

/** The address of the GitHub issue a group the team chose to build became. */
export function IssueForm({ groupId, issueUrl, newIssue, unsure }: { groupId: string; issueUrl: string | null; newIssue: string; unsure: boolean }) {
  const [url, setUrl] = useState(issueUrl ?? "");
  const { pending, at, rest, done, run } = useCaseAction<ReviewField>();
  return (
    <div className="grid gap-y-3">
      {unsure ? <p className="text-[15px] leading-[1.5] text-text">{w.issue.unsureFirst}</p> : null}
      <p className="text-[18px]">
        <a href={newIssue} target="_blank" rel="noopener noreferrer" className="underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted">
          {w.issue.open}
        </a>
      </p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          run(() => keepFeedbackIssue({ groupId, url }), { doneMessage: w.issue.saved });
        }}
        className="flex flex-wrap items-end gap-x-4 gap-y-3"
      >
        <TextField
          id={`issue-${groupId}`}
          label={w.issue.label}
          hint={w.issue.hint}
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          error={at("url")}
          readOnly={pending}
          width="w-full max-w-[640px]"
        />
        <SecondaryButton type="submit" busy={pending}>
          {pending ? w.issue.saving : w.issue.save}
        </SecondaryButton>
        <div className="basis-full">
          <FormMessage error={rest} done={done} />
        </div>
      </form>
    </div>
  );
}

/** Clears the issue address of a group whose answer is no longer a build. */
export function ClearIssueButton({ groupId }: { groupId: string }) {
  const { pending, rest, run } = useCaseAction<ReviewField>();
  return (
    <div>
      {/* delete-confirm-allow: empties one address field, which can be typed in again. */}
      <TextButton type="button" busy={pending} onClick={() => run(() => keepFeedbackIssue({ groupId, url: "" }))}>
        {pending ? w.issue.clearing : w.issue.clear}
      </TextButton>
      <FormMessage error={rest} />
    </div>
  );
}

/** Places a piece no group holds in one of the page's open groups. */
export function PlacePieceForm({ pieceId, groups }: { pieceId: string; groups: readonly { id: string; title: string }[] }) {
  const [group, setGroup] = useState("");
  const { pending, at, rest, done, run } = useCaseAction<ReviewField>();
  if (groups.length === 0) return <p className="text-[15px] text-muted">{w.place.none}</p>;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || group === "") return;
        run(() => placeFeedbackPiece({ pieceId, groupId: group }));
      }}
      className="flex flex-wrap items-end gap-x-4 gap-y-3"
    >
      <SelectField id={`place-${pieceId}`} label={w.place.label} value={group} onChange={(e) => setGroup(e.target.value)} error={at("group")} disabled={pending}>
        <option value="">{w.place.choose}</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.title}
          </option>
        ))}
      </SelectField>
      <SecondaryButton type="submit" busy={pending} disabled={group === ""}>
        {pending ? w.place.busy : w.place.button}
      </SecondaryButton>
      <div className="basis-full">
        <FormMessage error={rest} done={done} />
      </div>
    </form>
  );
}

/**
 * Takes a piece out of its group, so the next review reads it again; for a
 * piece a failed review set aside, the same call sends it back to the next
 * review (team_feedback_place() with no group).
 */
export function TakeOutButton({ pieceId, sendBack = false }: { pieceId: string; sendBack?: boolean }) {
  const { pending, rest, run } = useCaseAction<ReviewField>();
  return (
    <div>
      <TextButton type="button" busy={pending} onClick={() => run(() => placeFeedbackPiece({ pieceId, groupId: null }))}>
        {sendBack ? (pending ? w.setAside.backBusy : w.setAside.back) : pending ? w.place.outBusy : w.place.out}
      </TextButton>
      <FormMessage error={rest} />
    </div>
  );
}
