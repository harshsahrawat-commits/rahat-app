"use client";

/**
 * The owner's hand on the week-two plan (docs/adapting-plan.md, section 5.5;
 * pull request A11): making the next version with his lines on Finance and
 * on who will be able to see what, his check of the newest version, the
 * heads' go-ahead, his answer on each thing Rahat does not do yet, and the
 * heads' choice where the school said two things, who each rule is for
 * (audit F-045), and the name and steps of a rule that is a procedure
 * (Harsh, 28 November 2026). Every action makes the plan from the case on the server (app/actions/case-plan.ts); the screen
 * sends only what the owner typed or chose.
 */

import { useState } from "react";
import { answerCaseGap, checkCasePlan, chooseCaseAccount, makeCasePlan, markCaseGapLibrary, markCaseRuleFor, recordCasePlanGoAhead, saveCaseProcedure, type PlanField } from "@/app/actions/case-plan";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import type { LibraryMark, OwnerAnswer } from "@/lib/adapting/plan";
import { useCaseAction } from "../useCaseAction";
import { GO_AHEAD_FROM_CHARS, LIBRARY_FOUND_CHARS, PLAN_COPY } from "./plan-copy";
import type { ChoiceView, GapView, ProcedureView, RuleFor, RuleView, VersionView } from "./plan-view";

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

/** The team's check of what Rahat already has, before the owner's answer on a gap (A17). */
function LibraryCheck({ slug, gap, places }: { slug: string; gap: GapView; places: readonly Place[] }) {
  const [changing, setChanging] = useState(false);
  const [found, setFound] = useState(gap.library?.found ?? "");
  const [builtOpen, setBuiltOpen] = useState(false);
  const [place, setPlace] = useState("");
  const { pending, at, rest, run } = useCaseAction<PlanField>();
  const close = () => {
    setChanging(false);
    setBuiltOpen(false);
  };
  const mark = (k: LibraryMark | null) =>
    run(() => markCaseGapLibrary(slug, { findingId: gap.id, mark: k, found, ...(k === "built" ? { place } : {}) }), { onDone: close });
  if (gap.library && !changing) {
    return (
      <div className="mt-2">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[15px] leading-[1.5] text-text">{w.library.marked[gap.library.mark]}</p>
          <TextButton type="button" onClick={() => setChanging(true)}>
            {w.library.change}
          </TextButton>
          <TextButton type="button" busy={pending} onClick={() => mark(null)}>
            {w.library.takeBack}
          </TextButton>
        </div>
        <p className="mt-1 whitespace-pre-line text-[15px] leading-[1.5] text-muted">{gap.library.found}</p>
        {/* A refused or failed "Withdraw check" says why here, as the form below does. */}
        <FormMessage error={rest} />
      </div>
    );
  }
  return (
    <div className="mt-3 grid gap-y-3">
      <p className="text-[15px] leading-[1.5] text-muted">{w.library.lead}</p>
      <TextAreaField
        id={`library-${gap.id}`}
        label={w.library.found}
        hint={w.library.foundHint}
        rows={3}
        maxLength={LIBRARY_FOUND_CHARS}
        value={found}
        onChange={(e) => setFound(e.target.value)}
        error={at("found")}
        readOnly={pending}
        width="w-full"
      />
      <div className="flex flex-wrap items-center gap-3">
        <SecondaryButton type="button" busy={pending} onClick={() => setBuiltOpen(true)}>
          {w.library.built}
        </SecondaryButton>
        <SecondaryButton type="button" busy={pending} onClick={() => mark("partly_built")}>
          {w.library.partlyBuilt}
        </SecondaryButton>
        <SecondaryButton type="button" busy={pending} onClick={() => mark("new")}>
          {w.library.isNew}
        </SecondaryButton>
        {gap.library ? (
          <TextButton type="button" onClick={close}>
            {w.library.cancel}
          </TextButton>
        ) : null}
      </div>
      {builtOpen ? (
        <div className="grid gap-y-3">
          <SelectField
            id={`library-place-${gap.id}`}
            label={w.library.where}
            hint={w.library.whereHint}
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            error={at("place")}
            disabled={pending}
            width="w-full"
          >
            <option value="">{w.library.choosePlace}</option>
            {places.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </SelectField>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={pending} onClick={() => mark("built")}>
              {w.library.sortAgain}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setBuiltOpen(false)}>
              {w.library.cancel}
            </TextButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={rest} />
    </div>
  );
}

type Place = { key: string; label: string };

/** The team's check, then the owner's answer, on one thing Rahat does not do yet. */
function GapAnswer({ slug, gap, places }: { slug: string; gap: GapView; places: readonly Place[] }) {
  const [changing, setChanging] = useState(false);
  const { pending, any, run } = useCaseAction<PlanField>();
  const answer = (a: OwnerAnswer) => run(() => answerCaseGap(slug, { findingId: gap.id, answer: a }), { onDone: () => setChanging(false) });
  // Answered only once the check says Rahat does not already do it.
  const answerable = gap.library !== null && gap.library.mark !== "built";
  return (
    <li className="rounded-md border border-border p-4">
      <p className="text-[17px] leading-[1.5] text-text">{gap.sentence}</p>
      {gap.why ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{w.gaps.need(gap.why)}</p> : null}
      <LibraryCheck slug={slug} gap={gap} places={places} />
      {!answerable ? null : gap.answer && !changing ? (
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

export function GapAnswers({ slug, gaps, places }: { slug: string; gaps: readonly GapView[]; places: readonly Place[] }) {
  if (gaps.length === 0) return <p className="mt-3 text-[15px] leading-[1.5] text-muted">{w.gaps.none}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {gaps.map((g) => (
        <GapAnswer key={g.id} slug={slug} gap={g} places={places} />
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

/** Who one rule is for: saved as soon as the team picks another. */
function RuleForPick({ slug, rule, choices }: { slug: string; rule: RuleView; choices: readonly { value: RuleFor; label: string }[] }) {
  const { pending, any, run } = useCaseAction<PlanField>();
  return (
    <li className="rounded-md border border-border p-4">
      <p className="text-[16px] leading-[1.5] text-text">{rule.sentence}</p>
      <SelectField
        id={`rule-for-${rule.id}`}
        label={w.rules.label}
        frameClassName="mt-2"
        value={rule.forWho}
        onChange={(e) => run(() => markCaseRuleFor(slug, { findingId: rule.id, forWho: e.target.value }))}
        disabled={pending}
        width="w-full"
      >
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </SelectField>
      <FormMessage error={any} />
    </li>
  );
}

export function RulesFor({ slug, rules, choices }: { slug: string; rules: readonly RuleView[]; choices: readonly { value: RuleFor; label: string }[] }) {
  if (rules.length === 0) return <p className="mt-3 text-[15px] leading-[1.5] text-muted">{w.rules.none}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {rules.map((r) => (
        <RuleForPick key={r.id} slug={slug} rule={r} choices={choices} />
      ))}
    </ul>
  );
}

/** One rule's name and steps: read as kept, and typed again when the team opens them. */
function ProcedureSteps({ slug, rule }: { slug: string; rule: ProcedureView }) {
  const [typed, setTyped] = useState<{ name: string; steps: string } | null>(null);
  const { pending, at, rest, run, clear } = useCaseAction<PlanField>();
  const p = w.procedures;
  const close = () => {
    setTyped(null);
    clear();
  };
  return (
    <li className="rounded-md border border-border p-4">
      <p className="text-[16px] leading-[1.5] text-text">{rule.sentence}</p>
      {typed === null ? (
        <>
          {rule.name !== null ? (
            <div className="mt-3">
              <p className="text-[16px] font-semibold leading-[1.5] text-text">{rule.name}</p>
              <ol className="mt-1 list-decimal space-y-1 pl-6 text-[16px] leading-[1.5] text-text [overflow-wrap:anywhere]">
                {rule.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          ) : null}
          <TextButton type="button" className="mt-2" onClick={() => setTyped({ name: rule.name ?? "", steps: rule.steps.join("\n") })}>
            {rule.name === null ? p.add : p.change}
          </TextButton>
        </>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (pending) return;
            run(() => saveCaseProcedure(slug, { findingId: rule.id, ...typed }), { onDone: () => setTyped(null) });
          }}
          className="mt-3 grid gap-y-4"
        >
          <TextField
            id={`procedure-name-${rule.id}`}
            label={p.name}
            hint={p.nameHint}
            value={typed.name}
            onChange={(e) => setTyped({ ...typed, name: e.target.value })}
            error={at("name")}
            readOnly={pending}
            autoComplete="off"
            width="w-full"
          />
          <TextAreaField
            id={`procedure-steps-${rule.id}`}
            label={p.steps}
            hint={rule.name === null ? p.stepsHint : `${p.stepsHint} ${p.emptyHint}`}
            rows={6}
            value={typed.steps}
            onChange={(e) => setTyped({ ...typed, steps: e.target.value })}
            error={at("steps")}
            readOnly={pending}
            width="w-full"
          />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? p.saving : p.save}
            </PrimaryButton>
            <TextButton type="button" busy={pending} onClick={close}>
              {p.cancel}
            </TextButton>
          </div>
          <FormMessage error={rest} />
        </form>
      )}
    </li>
  );
}

export function ProceduresWithSteps({ slug, rules }: { slug: string; rules: readonly ProcedureView[] }) {
  if (rules.length === 0) return <p className="mt-3 text-[15px] leading-[1.5] text-muted">{w.procedures.none}</p>;
  return (
    <ul className="mt-4 space-y-3">
      {rules.map((r) => (
        <ProcedureSteps key={r.id} slug={slug} rule={r} />
      ))}
    </ul>
  );
}
