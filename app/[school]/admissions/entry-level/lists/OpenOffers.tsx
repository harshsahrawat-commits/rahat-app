"use client";

/**
 * Offers still open on an entry Class's published lists (docs/admissions.md,
 * step 21b), shown with a later list: it offers the seats children did not
 * keep, so it is published only once every earlier offer is settled. Each
 * child links to their application, where the office admits or records a
 * no; those past the family's last day are marked lapsed here in one go,
 * asked once more, each family emailed. With none left it says so, and stays
 * on the page, so the message of the last save (who couldn't be emailed)
 * stays too. Whoever admits children does this, the admin too (#1025). The
 * save lives here, so its hook keeps
 * waking a redraw Next.js 15.5 leaves stuck (useSetupAction, #252).
 */

import Link from "next/link";
import { useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { lapseOffers } from "@/app/actions/entry-offers";
import type { Round } from "@/lib/admissions/entry-lists";
import type { Terms } from "@/lib/terms";
import { listsCopy } from "./copy";

export type OpenOfferLine = {
  applicationId: string;
  childName: string;
  reference: string;
  round: Round;
  /** The family's last day, as the page words it. */
  until: string | null;
  lapsable: boolean;
};

export default function OpenOffers({ school, offers, decides, terms }: { school: string; offers: OpenOfferLine[]; decides: boolean; terms: Terms }) {
  const words = listsCopy(terms).open;
  const action = useSetupAction();
  const [asking, setAsking] = useState(false);
  const lapsable = offers.filter((o) => o.lapsable);

  return (
    <section className="flex flex-col items-start gap-3 rounded-md border border-border bg-surface p-5" aria-labelledby="open-offers-heading">
      <h2 id="open-offers-heading" className="font-heading font-semibold text-text text-[22px] leading-[1.3]">
        {words.heading}
      </h2>
      <p className="max-w-[70ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>
      {offers.length === 0 ? <p className="text-[18px] text-text">{words.none}</p> : null}
      <ul className="flex flex-col gap-2">
        {offers.map((o) => (
          <li key={o.applicationId} className="text-[18px] text-text">
            <Link href={`/${school}/admissions/${o.applicationId}`} className="font-medium underline underline-offset-4 decoration-muted/60 hover:decoration-text">
              {o.childName}
            </Link>{" "}
            <span className="tabular-nums text-muted">{o.reference}</span>
            <span className="block text-[15px] text-muted">{o.lapsable && o.until ? words.past(o.round, o.until) : words.line(o.round, o.until)}</span>
          </li>
        ))}
      </ul>
      {decides && lapsable.length > 0 && !asking ? (
        <SecondaryButton type="button" onClick={() => setAsking(true)}>
          {words.button(lapsable.length)}
        </SecondaryButton>
      ) : null}
      {asking ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
          <p className="max-w-[70ch] text-[18px] text-text">{words.ask(lapsable.length)}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => lapseOffers(school, lapsable.map((o) => o.applicationId)), {
                  doneMessage: (r) => words.done(r.lapsed, r.emailed, r.notEmailed),
                  onDone: () => setAsking(false),
                })
              }
            >
              {words.yes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {words.cancel}
            </TextButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={action.error} done={action.done} />
    </section>
  );
}
