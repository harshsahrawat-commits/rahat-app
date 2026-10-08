"use client";

/**
 * Building and publishing an entry Class's next list (docs/admissions.md,
 * steps 16 and 21b), for whoever admits children. Building is safe to
 * repeat: it rebuilds the draft. Publishing is asked once more, since a
 * published list is fixed, and is saved only from the draft this page
 * showed. The actions revalidate the school's pages, so the page redraws
 * with the list (useSetupAction, which also wakes a redraw Next.js 15.5
 * leaves stuck, #252).
 */

import { useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { buildList, publishList } from "@/app/actions/entry-lists";
import type { Round } from "@/lib/admissions/entry-lists";
import type { Terms } from "@/lib/terms";
import { listsCopy } from "./copy";

export default function ListActions({
  school,
  schemeId,
  classLevelId,
  round,
  list,
  canBuild,
  publishBlocked,
  terms,
}: {
  school: string;
  schemeId: string;
  classLevelId: string;
  /** The list this builds: the next one (build_entry_list). */
  round: Round;
  list: { id: string; status: "draft" | "published"; builtAt: string } | null;
  canBuild: boolean;
  /** Why the draft can't be published yet, or null when it can. */
  publishBlocked: string | null;
  terms: Terms;
}) {
  const copy = listsCopy(terms);
  const build = useSetupAction();
  const publish = useSetupAction();
  const [asking, setAsking] = useState(false);

  if (list?.status === "published") return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton
          type="button"
          busy={build.pending}
          disabled={!canBuild}
          onClick={() => {
            // A new build answers the last publish's question: ask again from it.
            setAsking(false);
            publish.setError(null);
            build.run(() => buildList(school, schemeId, classLevelId), { doneMessage: copy.built });
          }}
        >
          {list ? copy.rebuild : copy.build(round)}
        </PrimaryButton>
        {list && !asking ? (
          <SecondaryButton type="button" disabled={publishBlocked !== null} onClick={() => setAsking(true)}>
            {copy.publish(round)}
          </SecondaryButton>
        ) : null}
      </div>
      <FormMessage error={build.error} done={build.done} />
      {list && publishBlocked ? <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{publishBlocked}</p> : null}
      {list && asking ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
          <p className="text-[18px] text-text">{copy.publishAsk}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={publish.pending}
              onClick={() => publish.run(() => publishList(school, list.id, list.builtAt), { doneMessage: copy.published, onDone: () => setAsking(false) })}
            >
              {copy.publishYes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {copy.cancel}
            </TextButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={publish.error} done={publish.done} />
    </div>
  );
}
