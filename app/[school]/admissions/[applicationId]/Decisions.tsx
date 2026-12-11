"use client";

/**
 * The office's decisions on one application (docs/admissions.md, step 7):
 * accepting (step 8, its own page) while the application is open to it
 * (ACCEPTS_FROM), the next steps open from its status (NEXT_STEPS), the ones
 * that tell the family or close the application asked once more in place,
 * and the admission test result for Classes IX and XI. Each decision is saved from
 * the status this page was read at, so two people can't decide at once. The
 * actions revalidate the school's pages, so the page redraws with the change
 * (as School set-up does, useSetupAction.ts, which also wakes a redraw that
 * Next.js 15.5 leaves stuck, #252).
 */

import { useState } from "react";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { FormMessage, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import { decideApplication, saveTestResult } from "@/app/actions/admission-decisions";
import { ACCEPTS_FROM, NEXT_STEPS, type Status } from "@/lib/admissions/applications";
import type { Terms } from "@/lib/terms";
import { applicationCopy } from "./copy";

/** The steps asked once more before they happen: they email the family, or close the application. */
const ASKED = new Set<Status>(["declined", "offered", "withdrawn"]);

/** A link that looks like the page's main button. */
const PRIMARY_LINK =
  "inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-4 py-2 text-[15px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function Decisions({
  school,
  applicationId,
  status,
  terms,
  testable,
  testResult,
  entry = null,
}: {
  school: string;
  applicationId: string;
  status: Status;
  terms: Terms;
  testable: boolean;
  testResult: string | null;
  /** An entry-level application (step 21a): admitted only while its offer on a list is open, and offered only by the lists. */
  entry?: { open: boolean } | null;
}) {
  const copy = applicationCopy(terms);
  const [asking, setAsking] = useState<Status | null>(null);
  const [note, setNote] = useState("");
  const [result, setResult] = useState(testResult ?? "");
  // The same save as School set-up (useSetupAction): the action revalidates
  // the school's pages, so this page redraws with the new status and history.
  const action = useSetupAction();
  const [field, setField] = useState<"note" | "result" | null>(null);
  const pending = action.pending;

  function decide(to: Status) {
    setField(null);
    action.run(
      async () => {
        const r = await decideApplication(school, applicationId, status, to, to === "declined" ? note : "");
        if (!r.ok) setField(r.field ?? null);
        return r.ok ? r : { ok: false as const, error: r.error };
      },
      {
        doneMessage: (r) => (r.emailedTo ? copy.decide.done.emailed(r.emailedTo) : r.emailFailed ? copy.decide.done.notEmailed : copy.decide.done.saved),
        onDone: () => {
          setAsking(null);
          setNote("");
        },
      },
    );
  }

  function saveResult() {
    setField(null);
    action.run(
      async () => {
        const r = await saveTestResult(school, applicationId, result);
        if (!r.ok) setField(r.field ?? null);
        return r.ok ? r : { ok: false as const, error: r.error };
      },
      { doneMessage: copy.test.saved },
    );
  }

  const label = (to: Status): string => {
    if (to === "under_review" && (status === "declined" || status === "withdrawn")) return copy.decide.reopen;
    if (to === "waiting_list" && status === "offered") return copy.decide.backToWaitingList;
    return copy.decide.actions[to as keyof typeof copy.decide.actions];
  };

  // An entry Class's lists decide its offers and its waiting list (step 21a).
  const steps = NEXT_STEPS[status].filter((to) => !(entry && (to === "offered" || to === "waiting_list")));
  const accepts = ACCEPTS_FROM.includes(status) && (!entry || entry.open);

  return (
    <div className="flex flex-col gap-5">
      {asking ? (
        <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4">
          <p className="text-[15px] leading-[1.55] text-text">
            {asking === "declined" ? copy.decide.decline.hint : asking === "offered" ? copy.decide.offer.hint : copy.decide.withdraw.hint}
          </p>
          {asking === "declined" ? (
            <TextAreaField
              id="decision-note"
              label={
                <>
                  {copy.decide.decline.reason} <span className="text-[15px] font-normal text-muted">{copy.decide.decline.optional}</span>
                </>
              }
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              readOnly={pending}
              error={field === "note" ? action.error : null}
              width="w-full"
            />
          ) : null}
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="button" busy={pending} onClick={() => decide(asking)}>
              {asking === "declined" ? copy.decide.decline.send : asking === "offered" ? copy.decide.offer.send : copy.decide.withdraw.send}
            </PrimaryButton>
            <SecondaryButton type="button" busy={pending} onClick={() => setAsking(null)}>
              {copy.decide.cancel}
            </SecondaryButton>
          </div>
        </div>
      ) : steps.length > 0 || accepts ? (
        <div className="flex flex-wrap gap-2">
          {accepts ? (
            // A plain link, as on the list of applications: Next.js 15.5 can stall its Link after a page's first load (#252).
            <a href={`/${school}/admissions/${applicationId}/accept`} className={PRIMARY_LINK}>
              {copy.decide.accept}
            </a>
          ) : null}
          {steps.map((to, i) => {
            const Button = i === 0 && !accepts ? PrimaryButton : SecondaryButton;
            return (
              <Button
                key={to}
                type="button"
                busy={pending}
                onClick={() => {
                  action.setError(null);
                  if (ASKED.has(to)) setAsking(to);
                  else decide(to);
                }}
              >
                {label(to)}
              </Button>
            );
          })}
        </div>
      ) : null}

      <FormMessage error={field ? null : action.error} done={action.done} />

      {testable ? (
        <div className="flex flex-col gap-3 border-t border-border pt-5">
          <TextField
            id="test-result"
            label={copy.test.label}
            hint={copy.test.hint}
            value={result}
            onChange={(e) => setResult(e.target.value)}
            readOnly={pending}
            error={field === "result" ? action.error : null}
          />
          <div>
            <SecondaryButton type="button" busy={pending} onClick={saveResult}>
              {copy.test.save}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
