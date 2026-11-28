"use client";

/**
 * This morning's questions on a school's case file, as the Rahat team works
 * on them (docs/adapting-plan.md, section 5.4; capability 6, A9): each
 * question by email is approved as it is, or with its words changed, or
 * withdrawn; and each person with approved questions is sent them in one
 * email, a few at a time, from Rahat's own address. A question asked in
 * person is the owner's to ask on a visit. Nothing goes until the team
 * presses Send. The words are in emails-view.ts and night-view.ts.
 */

import { useState } from "react";
import { approveCaseQuestion, changeCaseQuestion, sendCaseEmail, withdrawCaseQuestion, type CaseEmailField } from "@/app/actions/case-emails";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import { EMAIL_COPY } from "./emails-copy";
import type { PersonEmailView } from "./emails-view";
import { NIGHT_COPY, type NightQuestionView } from "./night-view";
import { useCaseAction } from "./useCaseAction";

const muted = "text-[15px] leading-[1.5] text-muted";

function Question({ slug, q }: { slug: string; q: NightQuestionView }) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(q.text);
  const { pending, at, rest, any, run } = useCaseAction<CaseEmailField>();
  return (
    <li className="rounded-md border border-border p-4">
      <p className={muted}>
        {q.to}
        {q.byEmail && q.approved ? <span className="ml-2 font-semibold text-text">· {EMAIL_COPY.approved}</span> : null}
      </p>
      {editing ? (
        <form
          noValidate
          className="mt-2 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (pending) return;
            run(() => changeCaseQuestion(slug, { questionId: q.id, body }), { onDone: () => setEditing(false) });
          }}
        >
          <TextAreaField id={`q-${q.id}-words`} label={EMAIL_COPY.edit} value={body} onChange={(e) => setBody(e.target.value)} error={at("words")} rows={3} maxLength={2000} readOnly={pending} />
          <FormMessage error={rest} />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {EMAIL_COPY.save}
            </PrimaryButton>
            <SecondaryButton type="button" busy={pending} onClick={() => (setEditing(false), setBody(q.text))}>
              {EMAIL_COPY.cancel}
            </SecondaryButton>
          </div>
        </form>
      ) : (
        <p className="mt-1 text-[17px] leading-[1.5] text-text">{q.text}</p>
      )}
      {q.why ? <p className={`mt-1 ${muted}`}>{NIGHT_COPY.whyAsk(q.why)}</p> : null}
      {q.unsure ? <p className="mt-1 text-[15px] leading-[1.5] text-text">{NIGHT_COPY.lookClosely(q.unsure)}</p> : null}
      {!q.byEmail ? <p className={`mt-1 ${muted}`}>{EMAIL_COPY.inPerson}</p> : null}
      {q.byEmail && !editing ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <TextButton type="button" busy={pending} onClick={() => run(() => approveCaseQuestion(slug, { questionId: q.id, approved: !q.approved }))}>
            {q.approved ? EMAIL_COPY.takeBack : EMAIL_COPY.approve}
          </TextButton>
          <TextButton type="button" busy={pending} onClick={() => setEditing(true)}>
            {EMAIL_COPY.edit}
          </TextButton>
          <TextButton type="button" busy={pending} onClick={() => run(() => withdrawCaseQuestion(slug, { questionId: q.id }))}>
            {EMAIL_COPY.withdraw}
          </TextButton>
        </div>
      ) : null}
      {editing ? null : <div className="mt-2"><FormMessage error={any} /></div>}
    </li>
  );
}

function PersonEmail({ slug, view }: { slug: string; view: PersonEmailView }) {
  const [askedBy, setAskedBy] = useState(view.next.ok ? view.next.askedBy : "");
  const { pending, at, rest, run } = useCaseAction<CaseEmailField>();
  const next = view.next;
  return (
    <div className="rounded-md border border-border p-4">
      <h5 className="text-[17px] font-semibold text-text">{view.title}</h5>
      {view.last ? <p className={`mt-1 ${muted}`}>{view.last}</p> : null}
      {!next.ok ? (
        // Someone whose questions have all gone is told nothing more than how the last email went.
        view.waiting ? <p className={`mt-2 ${muted}`}>{EMAIL_COPY.cannotSend[next.reason]}</p> : null
      ) : (
        <form
          noValidate
          className="mt-2 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (pending) return;
            run(() => sendCaseEmail(slug, { personId: view.personId, askedBy: next.first ? askedBy : undefined }));
          }}
        >
          <p className={muted}>{EMAIL_COPY.willCarry(next.questions.length)}</p>
          <ol className="list-decimal space-y-1 pl-5 text-[16px] leading-[1.5] text-text">
            {next.questions.map((q) => (
              <li key={q.id}>{q.body}</li>
            ))}
          </ol>
          {next.first ? (
            <>
              <p className={muted}>{EMAIL_COPY.firstLead}</p>
              <TextField
                id={`email-${view.personId}-asked-by`}
                label={EMAIL_COPY.askedByLabel}
                hint={EMAIL_COPY.askedByHint}
                value={askedBy}
                onChange={(e) => setAskedBy(e.target.value)}
                error={at("askedBy")}
                maxLength={300}
                readOnly={pending}
                autoComplete="off"
                width="w-full"
              />
            </>
          ) : null}
          <PrimaryButton type="submit" busy={pending}>
            {pending ? EMAIL_COPY.sending : EMAIL_COPY.send}
          </PrimaryButton>
          <FormMessage error={rest} />
        </form>
      )}
    </div>
  );
}

export default function MorningQuestions({ slug, questions, emails }: { slug: string; questions: NightQuestionView[]; emails: PersonEmailView[] }) {
  return (
    <>
      {questions.length ? (
        <ol className="mt-3 space-y-4">
          {questions.map((q) => (
            <Question key={`${q.id}-${q.text}-${q.approved}`} slug={slug} q={q} />
          ))}
        </ol>
      ) : (
        <p className={`mt-2 ${muted}`}>{NIGHT_COPY.noQuestions}</p>
      )}
      {emails.length ? (
        <div className="mt-6 space-y-4">
          {emails.map((e) => (
            <PersonEmail key={e.personId} slug={slug} view={e} />
          ))}
        </div>
      ) : null}
    </>
  );
}
