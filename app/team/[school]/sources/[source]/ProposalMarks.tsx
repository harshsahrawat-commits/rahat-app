"use client";

/**
 * The marks a member of the Rahat team puts on a reading (docs/adapting-plan.md,
 * section 5.2; pull request A3): "I checked this against the file", which
 * can be taken back, and "This is wrong: set it aside", which asks first. A
 * reading set aside is kept and can be put back as the one in use. The
 * database stamps who made each mark (app/actions/case-reading.ts).
 */

import { useState } from "react";
import { markCaseProposal, type ReadField } from "@/app/actions/case-reading";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { READ_COPY } from "../../reading-copy";
import { useCaseAction } from "../../useCaseAction";

const words = READ_COPY.marks;

export default function ProposalMarks({ slug, proposalId, what, checked, removed }: { slug: string; proposalId: string; what: string; checked: boolean; removed: boolean }) {
  const [asking, setAsking] = useState(false);
  const { pending, any, run } = useCaseAction<ReadField>();
  const mark = (which: "checked" | "removed", on: boolean, onDone?: () => void) => run(() => markCaseProposal(slug, { proposalId, mark: which, on }), { onDone });

  if (removed) {
    return (
      <>
        <TextButton type="button" busy={pending} aria-label={words.putBackAria(what)} onClick={() => mark("removed", false)}>
          {words.putBack}
        </TextButton>
        {any ? (
          <p role="alert" className="text-[15px] text-primary-hover">
            {any}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <div className="mt-6">
      {asking ? (
        <div
          role="group"
          aria-labelledby={`reading-${proposalId}-ask`}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) setAsking(false);
          }}
          className="flex max-w-[44rem] flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4"
        >
          <p id={`reading-${proposalId}-ask`} className="text-[15px] leading-[1.5] text-text">
            {words.removeQuestion}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton type="button" busy={pending} autoFocus onClick={() => setAsking(false)}>
              {words.cancel}
            </SecondaryButton>
            <PrimaryButton type="button" busy={pending} onClick={() => mark("removed", true, () => setAsking(false))}>
              {pending ? words.removing : words.removeConfirm}
            </PrimaryButton>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {checked ? (
            <TextButton type="button" busy={pending} aria-label={words.uncheckAria(what)} onClick={() => mark("checked", false)}>
              {words.uncheck}
            </TextButton>
          ) : (
            <SecondaryButton type="button" busy={pending} aria-label={words.checkAria(what)} onClick={() => mark("checked", true)}>
              {pending ? words.saving : words.check}
            </SecondaryButton>
          )}
          <TextButton type="button" busy={pending} aria-label={words.removeAria(what)} onClick={() => setAsking(true)}>
            {words.remove}
          </TextButton>
        </div>
      )}
      {any ? (
        <p role="alert" className="mt-2 text-[15px] text-primary-hover">
          {any}
        </p>
      ) : null}
    </div>
  );
}
