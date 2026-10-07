"use client";

/**
 * Twins on an entry Class's list (docs/admissions.md, step 16): the
 * applications Rahat thinks are twins, for the office to confirm, and the
 * twins already confirmed, to separate if Rahat was wrong. Twins go through
 * the list together (the owner, 7 October 2026). Nothing changes once the
 * list is published; the admin only sees.
 */

import { SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { confirmTwins, separateTwins } from "@/app/actions/entry-lists";
import type { Terms } from "@/lib/terms";
import { listsCopy, type ListsCopy } from "./copy";

export type TwinSuggestion = { ids: string[]; names: string[]; born: string };

export default function TwinsPanel({
  school,
  suggested,
  confirmed,
  decides,
  terms,
}: {
  school: string;
  suggested: TwinSuggestion[];
  confirmed: { set: string; names: string[] }[];
  /** Whoever admits children, while the list is not published. */
  decides: boolean;
  terms: Terms;
}) {
  const copy = listsCopy(terms).twins;
  if (suggested.length === 0 && confirmed.length === 0) return null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="twins-heading">
      <h2 id="twins-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
        {copy.heading}
      </h2>
      <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{copy.intro}</p>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-bg">
        {confirmed.map((t) => (
          <Twin key={t.set} school={school} copy={copy} label={copy.set(t.names)} note={copy.confirmed} kind="separate" ids={[t.set]} decides={decides} />
        ))}
        {suggested.map((t) => (
          <Twin
            key={t.ids.join(":")}
            school={school}
            copy={copy}
            label={`${copy.set(t.names)}, ${copy.born(t.born)}`}
            note={copy.suggested}
            kind="confirm"
            ids={t.ids}
            decides={decides}
          />
        ))}
      </ul>
    </section>
  );
}

function Twin({
  school,
  copy,
  label,
  note,
  kind,
  ids,
  decides,
}: {
  school: string;
  copy: ListsCopy["twins"];
  label: string;
  note: string;
  /** Confirm suggested twins (ids: their applications), or separate confirmed ones (ids: the set). */
  kind: "confirm" | "separate";
  ids: string[];
  decides: boolean;
}) {
  const action = useSetupAction();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[18px] font-medium text-text">{label}</span>
        <span className="text-[15px] text-muted">{note}</span>
        <FormMessage error={action.error} done={action.done} />
      </div>
      {!decides ? null : kind === "confirm" ? (
        <SecondaryButton type="button" busy={action.pending} onClick={() => action.run(() => confirmTwins(school, ids), { doneMessage: copy.confirmed })}>
          {copy.confirm}
        </SecondaryButton>
      ) : (
        <TextButton type="button" busy={action.pending} onClick={() => action.run(() => separateTwins(school, ids[0]!), { doneMessage: copy.separated })}>
          {copy.separate}
        </TextButton>
      )}
    </li>
  );
}
