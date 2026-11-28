"use client";

/**
 * The owner's hand on the week-two plan (docs/adapting-plan.md, section 5.5;
 * pull request A11): making the next version with his lines on Finance and
 * on who will be able to see what, his check of the newest version, the
 * heads' go-ahead, his answer on each thing Rahat does not do yet, and the
 * heads' choice where the school said two things. Every action makes the
 * plan from the case on the server (app/actions/case-plan.ts); the screen
 * sends only what the owner typed or chose.
 */

import { useState } from "react";
import { answerCaseGap, checkCasePlan, chooseCaseAccount, makeCasePlan, recordCasePlanGoAhead, type PlanField } from "@/app/actions/case-plan";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import type { OwnerAnswer } from "@/lib/adapting/plan";
import { useCaseAction } from "../useCaseAction";
import { GO_AHEAD_FROM_CHARS, PLAN_COPY } from "./plan-copy";
import type { ChoiceView, GapView, VersionView } from "./plan-view";

const w = PLAN_COPY;

/** The next version, from the case and the owner's two lists. */
export function MakePlan({ slug, next, finance, access }: { slug: string; next: number; finance: readonly string[]; access: readonly string[] }) {
  const [typed, setTyped] = useState({ finance: finance.join("\n"), access: access.join("\n") });
  const { pending, at, rest, done, run } = useCaseAction<PlanField>();
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        run(() => makeCasePlan(slug, typed), { doneMessage: (v) => w.make.done(v.version) });
      }}
      className="grid gap-y-5"
    >
      <TextAreaField
        id="plan-finance"
        label={w.make.finance}
        hint={w.make.financeHint}
        rows={4}
        value={typed.finance}
        onChange={(e) => setTyped((t) => ({ ...t, finance: e.target.value }))}
        error={at("finance")}
        readOnly={pending}
        width="w-full"
      />
      <TextAreaField
        id="plan-access"
        label={w.make.access}
        hint={w.make.accessHint}
        rows={5}
        value={typed.access}
        onChange={(e) => setTyped((t) => ({ ...t, access: e.target.value }))}
        error={at("access")}
        readOnly={pending}
        width="w-full"
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? w.make.busy : w.make.button(next)}
        </PrimaryButton>
      </div>
      <FormMessage error={rest} done={done} />
    </form>
  );
}

/** The owner's check and the heads' go-ahead on one version. */
export function VersionMarks({ slug, version }: { slug: string; version: VersionView }) {
  const [from, setFrom] = useState("");
  const { pending, at, rest, any, run } = useCaseAction<PlanField>();
  const v = w.version;
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {version.canCheck ? (
          <PrimaryButton type="button" busy={pending} onClick={() => run(() => checkCasePlan(slug, { planId: version.id, on: true }))}>
            {pending ? v.checking : v.check}
          </PrimaryButton>
        ) : null}
        {version.canTakeBackCheck ? (
          <TextButton type="button" busy={pending} onClick={() => run(() => checkCasePlan(slug, { planId: version.id, on: false }))}>
            {v.takeBackCheck}
          </TextButton>
        ) : null}
        {version.canTakeBackGoAhead ? (
          <TextButton type="button" busy={pending} onClick={() => run(() => recordCasePlanGoAhead(slug, { planId: version.id, on: false }))}>
            {v.takeBackGoAhead}
          </TextButton>
        ) : null}
      </div>
      {version.goAheadHeld ? <p className="text-[15px] leading-[1.5] text-text">{version.goAheadHeld}</p> : null}
      {version.canRecordGoAhead ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (pending) return;
            run(() => recordCasePlanGoAhead(slug, { planId: version.id, on: true, from }), { onDone: () => setFrom("") });
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <TextField
            id={`plan-from-${version.id}`}
            label={v.goAheadFrom}
            hint={v.goAheadHint}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            error={at("from")}
            maxLength={GO_AHEAD_FROM_CHARS}
            readOnly={pending}
            autoComplete="off"
            width="w-full sm:w-[36rem]"
          />
          <PrimaryButton type="submit" busy={pending}>
            {pending ? v.checking : v.recordGoAhead}
          </PrimaryButton>
        </form>
      ) : null}
      <FormMessage error={rest ?? (at("from") ? null : any)} />
    </div>
  );
}

/** The owner's answer on one thing Rahat does not do yet. */
function GapAnswer({ slug, gap }: { slug: string; gap: GapView }) {
  const [changing, setChanging] = useState(false);
  const { pending, any, run } = useCaseAction<PlanField>();
  const answer = (a: OwnerAnswer) => run(() => answerCaseGap(slug, { findingId: gap.id, answer: a }), { onDone: () => setChanging(false) });
  return (
    <li className="rounded-md border border-border p-4">
      <p className="text-[17px] leading-[1.5] text-text">{gap.sentence}</p>
      {gap.why ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{w.gaps.need(gap.why)}</p> : null}
      {gap.answer && !changing ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="text-[15px] leading-[1.5] text-text">{w.gaps.answered[gap.answer]}</p>
          <TextButton type="button" onClick={() => setChanging(true)}>
            {w.gaps.change}
          </TextButton>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <SecondaryButton type="button" busy={pending} onClick={() => answer("build_for_this_school")}>
            {w.gaps.buildHere}
          </SecondaryButton>
          <SecondaryButton type="button" busy={pending} onClick={() => answer("build_for_every_school")}>
            {w.gaps.build}
          </SecondaryButton>
          <SecondaryButton type="button" busy={pending} onClick={() => answer("not_planned")}>
            {w.gaps.notPlanned}
          </SecondaryButton>
        </div>
      )}
      <FormMessage error={any} />
    </li>
  );
}

export function GapAnswers({ slug, gaps }: { slug: string; gaps: readonly GapView[] }) {
  if (gaps.length === 0) return <p className="mt-3 text-[15px] leading-[1.5] text-muted">{w.gaps.none}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {gaps.map((g) => (
        <GapAnswer key={g.id} slug={slug} gap={g} />
      ))}
    </ul>
  );
}

/** The heads' choice where the school said two things. */
function HeadsChoice({ slug, choice }: { slug: string; choice: ChoiceView }) {
  const { pending, any, run } = useCaseAction<PlanField>();
  const chosen = choice.accounts.some((a) => a.chosen);
  return (
    <li className="rounded-md border border-border p-4">
      <p className="text-[17px] font-semibold leading-[1.5] text-text">{choice.what}</p>
      <ul className="mt-2 space-y-3">
        {choice.accounts.map((a) => (
          <li key={a.findingId}>
            <p className={`text-[16px] leading-[1.5] ${chosen && !a.chosen ? "text-muted" : "text-text"}`}>{a.sentence}</p>
            {a.chosen ? (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <p className="text-[15px] leading-[1.5] text-text">{w.choices.chosen(choice.chosenOn ?? "")}</p>
                <TextButton type="button" busy={pending} onClick={() => run(() => chooseCaseAccount(slug, { contradictionId: choice.id, findingId: null }))}>
                  {w.choices.takeBack}
                </TextButton>
              </div>
            ) : (
              <SecondaryButton
                type="button"
                busy={pending}
                className="mt-2"
                onClick={() => run(() => chooseCaseAccount(slug, { contradictionId: choice.id, findingId: a.findingId }))}
              >
                {w.choices.choose}
              </SecondaryButton>
            )}
          </li>
        ))}
      </ul>
      <FormMessage error={any} />
    </li>
  );
}

export function HeadsChoices({ slug, choices }: { slug: string; choices: readonly ChoiceView[] }) {
  if (choices.length === 0) return <p className="mt-3 text-[15px] leading-[1.5] text-muted">{w.choices.none}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {choices.map((c) => (
        <HeadsChoice key={c.id} slug={slug} choice={c} />
      ))}
    </ul>
  );
}
