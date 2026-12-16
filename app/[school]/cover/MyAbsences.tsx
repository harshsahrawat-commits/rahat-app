"use client";

/**
 * "You said you're away" on a teacher's home page: her absences from today
 * on, each with "Cancel absence". She may take one back at any time, also
 * once a substitute is confirmed: the substitutions of periods still to come
 * are called off and each substitute is told she is back (withdraw_absence(),
 * audit F-177).
 *
 * An absence her approved leave made says "On leave" and opens the Leave
 * page instead, where she cancels it or says she is back (docs/leave.md):
 * ending one there gives the right days back, and says why when it can't.
 */

import { withdrawAbsence } from "@/app/actions/cover";
import type { Terms } from "@/lib/terms";
import { SecondaryButton } from "../admin/ui/buttons";
import { FormMessage } from "../admin/ui/fields";
import { absenceSaid, coverCopy } from "./copy";
import { useCoverAction } from "./voice";

export type MyAbsence = { id: string; startsOn: string; endsOn: string; periodIds: readonly string[] | null; source: "self" | "in_charge" | "leave" };

export default function MyAbsences({
  slug,
  terms,
  today,
  absences,
  periodNames,
}: {
  slug: string;
  terms: Terms;
  today: string;
  absences: readonly MyAbsence[];
  /** Today's bell times by id, to name the periods of a day away. */
  periodNames: Record<string, string>;
}) {
  const copy = coverCopy(terms);
  return (
    <div className="mt-4">
      <h3 className="text-[16px] font-semibold text-text">{absences.some((a) => a.source === "leave") ? copy.cantCome.yoursAway : copy.cantCome.yours}</h3>
      <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-surface">
        {absences.map((a) =>
          a.source === "leave" ? (
            <OnLeave key={a.id} slug={slug} words={copy} when={absenceSaid(a, (id) => periodNames[id], today, Object.keys(periodNames))} />
          ) : (
            <Away key={a.id} slug={slug} words={copy} when={absenceSaid(a, (id) => periodNames[id], today, Object.keys(periodNames))} absenceId={a.id} />
          ),
        )}
      </ul>
    </div>
  );
}

function OnLeave({ slug, words, when }: { slug: string; words: ReturnType<typeof coverCopy>; when: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
      <p className="text-[16px] leading-[1.45] text-text">
        {when}
        <span className="text-muted">{` · ${words.cantCome.onLeave}`}</span>
      </p>
      <a
        href={`/${slug}/leave`}
        aria-label={words.cantCome.openLeaveAria(when)}
        className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
      >
        {words.cantCome.openLeave}
      </a>
    </li>
  );
}

function Away({ slug, words, when, absenceId }: { slug: string; words: ReturnType<typeof coverCopy>; when: string; absenceId: string }) {
  const action = useCoverAction();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
      <p className="text-[16px] leading-[1.45] text-text">{when}</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FormMessage error={action.error} done={action.done} />
        <SecondaryButton
          type="button"
          busy={action.pending}
          aria-label={words.cantCome.takeBackAria(when)}
          onClick={() => action.run(() => withdrawAbsence(slug, absenceId), { doneMessage: words.cantCome.takenBack, aloud: true, keepPlace: true })}
        >
          {words.cantCome.takeBack}
        </SecondaryButton>
      </div>
    </li>
  );
}
