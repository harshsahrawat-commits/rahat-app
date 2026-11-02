"use client";

/**
 * School set-up › Documents › Report cards (the documents' core, pull request
 * 7, part 2; the owner's answer 2 a): four cards, one per stage, each saying
 * which layout the stage's report cards are made from. Look at it opens the
 * stage's page (report-cards/[stage]), where the admin changes the card and
 * puts it in use; Use this card puts Rahat's card in use as it is, for a
 * stage that has none yet.
 */

import { useState } from "react";
import { chooseRahatsReportCard } from "@/app/actions/setup-layouts";
import type { HpcStage } from "@/lib/documents/hpc";
import { PrimaryButton } from "../ui/buttons";
import { useSetupAction } from "../ui/useSetupAction";
import { documentsCopy } from "./copy";

export type StageCard = { stage: HpcStage; name: string; classes: string; status: string; hasActive: boolean };

const LINK =
  "inline-flex items-center justify-center min-h-[44px] px-5 py-3 rounded-md text-[15px] font-medium bg-bg text-text border border-edge hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function ReportCards({ school, stages }: { school: string; stages: StageCard[] }) {
  const words = documentsCopy().cards;
  const action = useSetupAction();
  const [busy, setBusy] = useState<HpcStage | null>(null);
  const pending = action.pending;

  // The action refreshes School set-up's pages itself, so the card redraws in use.
  function choose(stage: HpcStage) {
    setBusy(stage);
    action.run(() => chooseRahatsReportCard(school, { stage }));
  }

  return (
    <section aria-labelledby="report-cards" className="mt-16 border-t border-divider pt-10">
      <h2 id="report-cards" className="font-heading font-semibold text-text text-[24px] leading-[1.2]">
        {words.heading}
      </h2>
      <p className="mt-3 max-w-[72ch] text-muted text-[16px] leading-[1.55]">{words.intro}</p>
      {/* Two to a row beside School set-up's list on a laptop, four on a wide screen: the room the cards have, not the screen's width, decides. */}
      <div className="@container mt-6">
        <ul className="grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-2 @min-[68rem]:grid-cols-4">
          {stages.map((s) => (
            <li key={s.stage} className="flex flex-col rounded-md border border-edge bg-bg p-5">
              <h3 className="font-heading font-semibold text-text text-[18px] leading-[1.3]">{s.name}</h3>
              <p className="mt-1 text-muted text-[15px]">{s.classes}</p>
              <p className="mt-4 flex-1 text-text text-[15px] leading-[1.5]">{s.status}</p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {/* A plain link: Next.js 15.5 can stall an in-app move from a long page (#252). */}
                <a href={`/${school}/admin/documents/report-cards/${s.stage}`} className={LINK}>
                  {words.look}
                </a>
                {s.hasActive ? null : (
                  <PrimaryButton type="button" busy={pending && busy === s.stage} onClick={() => choose(s.stage)}>
                    {pending && busy === s.stage ? words.using : words.useIt}
                  </PrimaryButton>
                )}
              </div>
              {action.error && busy === s.stage ? (
                <p role="alert" className="mt-3 text-[15px] text-primary-hover">
                  {action.error}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
