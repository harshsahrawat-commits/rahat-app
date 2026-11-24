"use client";

/**
 * "Open the case file": the one button on a school's page before its case is
 * open (docs/adapting-plan.md, section 5.1). Opening changes nothing at the
 * school and tells nobody there.
 */

import { openCase } from "@/app/actions/case-file";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { CASE_COPY } from "./case-view";
import { useCaseAction } from "./useCaseAction";

export default function OpenCaseButton({ slug }: { slug: string }) {
  const { pending, rest, run } = useCaseAction();
  const words = CASE_COPY.notOpen;
  return (
    <div className="mt-6 flex flex-col items-start gap-3">
      <PrimaryButton type="button" busy={pending} onClick={() => run(() => openCase(slug))}>
        {pending ? words.opening : words.open}
      </PrimaryButton>
      {rest ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {rest}
        </p>
      ) : null}
    </div>
  );
}
