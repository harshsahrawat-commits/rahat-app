"use client";

/**
 * One skill on "Your skills" (lib/agent/skills-page.ts, mock-up 4): its
 * name, its line, when it runs on a schedule and its steps, with the presses beside them. The owner's
 * own skill (or, for the admin, the school's) has Edit steps, Older
 * versions (each with "Use this version again") and Stop using it, which
 * asks first because it cannot be undone (the two-step pattern of
 * ConfirmRemove). A skill waiting for the admin's answer has Approve for all
 * staff and Decline, which asks first for the same reason. Each press goes
 * to app/actions/skills.ts and the page is read again; if it fails, the
 * card stays as it was with the reason.
 */

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ConfirmRemove, PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { answerSchoolSkill, changeSkillSteps, stopSkill, goBackToSkillVersion, type SkillPressResult } from "@/app/actions/skills";
import { SKILLS_PAGE_COPY as COPY, type SkillCard } from "@/lib/agent/skills-page";

type Mode = "change" | "answer" | "read";

function Steps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="mt-3 list-decimal pl-6 text-[18px] leading-[1.6] text-text">
      {steps.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ol>
  );
}

export default function SkillItem({ slug, card, mode }: { slug: string; card: SkillCard; mode: Mode }) {
  const router = useRouter();
  const ids = useId();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(card.stepsText);
  const [showOlder, setShowOlder] = useState(false);

  function press(what: string, run: () => Promise<SkillPressResult>, after?: () => void) {
    if (pending) return;
    setBusy(what);
    setError(null);
    start(async () => {
      const r = await run();
      setBusy(null);
      if (r.ok) {
        after?.();
        router.refresh();
      } else setError(r.error);
    });
  }

  return (
    <li className="flex flex-col gap-6 rounded-md border border-border bg-surface px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1">
        <h3 className="font-heading font-semibold text-text text-[22px] leading-[1.3]">{card.name}</h3>
        <p className="mt-1 text-muted text-[15px] leading-[1.5]">{card.line}</p>
        {card.ruleOut ? <p className="mt-1 text-text text-[15px] leading-[1.5]">{COPY.ruleOut}</p> : null}
        {card.schedules.map((w) => (
          <p key={w} className="mt-1 text-text text-[15px] leading-[1.5]">
            {w}
          </p>
        ))}

        {editing ? (
          <form
            className="mt-3 flex max-w-[880px] flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              press("edit", () => changeSkillSteps(slug, card.skillId, draft), () => setEditing(false));
            }}
          >
            <label htmlFor={`${ids}-steps`} className="text-[15px] font-medium text-text">
              {COPY.stepsLabel}
            </label>
            <textarea
              id={`${ids}-steps`}
              rows={Math.min(12, Math.max(4, draft.split("\n").length + 1))}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-describedby={`${ids}-steps-hint`}
              className="rounded-lg border border-edge bg-bg px-3 py-2 text-[18px] leading-[1.5] text-text focus:outline-2 focus:outline-offset-0 focus:outline-primary"
            />
            <p id={`${ids}-steps-hint`} className="text-muted text-[15px] leading-[1.5]">
              {COPY.stepsHint}
            </p>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton type="submit" busy={pending}>
                {busy === "edit" ? COPY.saving : COPY.save}
              </PrimaryButton>
              <SecondaryButton
                type="button"
                busy={pending}
                onClick={() => {
                  setEditing(false);
                  setDraft(card.stepsText);
                  setError(null);
                }}
              >
                {COPY.cancel}
              </SecondaryButton>
            </div>
          </form>
        ) : (
          <Steps steps={card.steps} />
        )}

        {showOlder && card.older.length > 0 ? (
          <ul aria-label={COPY.olderLabel(card.name)} className="mt-4 flex flex-col gap-4 border-t border-border pt-4">
            {card.older.map((v) => (
              <li key={v.n}>
                <p className="text-muted text-[15px] leading-[1.5]">{v.line}</p>
                <Steps steps={v.steps} />
                <SecondaryButton
                  type="button"
                  className="mt-2"
                  busy={pending}
                  aria-label={COPY.againLabel(card.name, v.n)}
                  onClick={() => press(`version-${v.n}`, () => goBackToSkillVersion(slug, card.skillId, v.n), () => setShowOlder(false))}
                >
                  {busy === `version-${v.n}` ? COPY.saving : COPY.again}
                </SecondaryButton>
              </li>
            ))}
          </ul>
        ) : null}

        {error ? (
          <p role="alert" className="mt-2 text-error text-[15px]">
            {error}
          </p>
        ) : null}
      </div>

      {mode === "change" && !editing ? (
        <div className="flex shrink-0 flex-col items-start gap-2 lg:w-[240px]">
          <SecondaryButton
            type="button"
            busy={pending}
            aria-label={COPY.editLabel(card.name)}
            onClick={() => {
              // The steps as they are now: after "Use this version again"
              // the page is read again, and a draft kept from before would
              // put the replaced version back on Save.
              setDraft(card.stepsText);
              setError(null);
              setEditing(true);
            }}
          >
            {COPY.edit}
          </SecondaryButton>
          {card.older.length > 0 ? (
            <SecondaryButton type="button" busy={pending} aria-label={COPY.olderLabel(card.name)} aria-expanded={showOlder} onClick={() => setShowOlder((s) => !s)}>
              {showOlder ? COPY.hideOlder : COPY.older}
            </SecondaryButton>
          ) : null}
          <ConfirmRemove
            label={COPY.stop}
            ariaLabel={COPY.stopLabel(card.name)}
            question={COPY.stopQuestion(card.name, card.scope === "school", card.schedules.length > 0, card.fromRules, card.ruleOut)}
            confirmLabel={COPY.stopConfirm}
            pendingLabel={COPY.stopping}
            cancelLabel={COPY.cancel}
            pending={busy === "stop"}
            onConfirm={() => press("stop", () => stopSkill(slug, card.skillId))}
          />
        </div>
      ) : null}

      {mode === "answer" ? (
        <div className="flex shrink-0 flex-col items-start gap-2 lg:w-[240px]">
          <PrimaryButton type="button" busy={pending} aria-label={COPY.approveLabel(card.name)} onClick={() => press("approve", () => answerSchoolSkill(slug, card.skillId, true))}>
            {busy === "approve" ? COPY.approving : COPY.approve}
          </PrimaryButton>
          <ConfirmRemove
            label={COPY.decline}
            ariaLabel={COPY.declineLabel(card.name)}
            question={COPY.declineQuestion(card.name)}
            confirmLabel={COPY.decline}
            pendingLabel={COPY.declining}
            cancelLabel={COPY.cancel}
            pending={busy === "decline"}
            onConfirm={() => press("decline", () => answerSchoolSkill(slug, card.skillId, false))}
          />
        </div>
      ) : null}
    </li>
  );
}
