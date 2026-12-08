"use client";

/**
 * School set-up › Timetable, "Cover suggestions" (docs/timetable.md, "The
 * Cover page"): how Rahat chooses whom to suggest when a teacher is away,
 * the owner's order of 15 November 2026 (decision 5a) by default. The most
 * covers it suggests for one teacher in a day (2 when the box is empty),
 * whether it ever offers the principal, and whom it puts first among those
 * free. Whoever arranges cover may choose anyone offered; the principal is
 * offered only when this says so (lib/timetable/suggest.ts).
 */

import { useState } from "react";
import { saveCoverRules } from "@/app/actions/setup-settings";
import { coverCopy } from "@/app/[school]/cover/copy";
import type { CoverOrder, CoverPrincipal } from "@/lib/settings/registry";
import type { Terms } from "@/lib/terms";
import { PrimaryButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";

const DEFAULT_MAX = 2;

export default function CoverRules({
  school,
  terms,
  rules,
}: {
  school: string;
  terms: Terms;
  /** As the school's settings read them (Rahat's 2 a day, never the principal, knows the class first, until changed). */
  rules: { maxADay: number; principal: CoverPrincipal; order: CoverOrder };
}) {
  const r = coverCopy(terms).rules;
  const [max, setMax] = useState(rules.maxADay === DEFAULT_MAX ? "" : String(rules.maxADay));
  const [principal, setPrincipal] = useState<string>(rules.principal);
  const [order, setOrder] = useState<string>(rules.order);
  const action = useSetupAction();

  return (
    <section aria-labelledby="cover-rules" className="mt-16">
      <h2 id="cover-rules" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {r.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{r.intro}</p>
      <form
        className="mt-6 max-w-[48rem] space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (action.pending) return;
          action.run(() => saveCoverRules(school, { maxADay: max, principal, order }), { doneMessage: r.saved });
        }}
      >
        <TextField
          id="cover-max-a-day"
          label={r.maxADay}
          hint={r.maxADayHint}
          inputMode="numeric"
          placeholder={String(DEFAULT_MAX)}
          value={max}
          onChange={(e) => setMax(e.target.value)}
          width={WIDTH.number}
          error={action.error === r.maxADayWrong ? action.error : null}
        />
        <ChoiceGroup
          name="cover-principal"
          legend={r.principal}
          layout="column"
          value={principal}
          onChange={setPrincipal}
          options={[
            { value: "never", label: r.principalNever },
            { value: "last", label: r.principalLast },
          ]}
        />
        <ChoiceGroup
          name="cover-order"
          legend={r.order}
          layout="column"
          value={order}
          onChange={setOrder}
          options={[
            { value: "knows_the_class", label: r.orderKnows },
            { value: "fewest_covers", label: r.orderFewest },
          ]}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? r.saving : r.save}
          </PrimaryButton>
          <FormMessage error={action.error === r.maxADayWrong ? null : action.error} done={action.done} />
        </div>
      </form>
    </section>
  );
}
