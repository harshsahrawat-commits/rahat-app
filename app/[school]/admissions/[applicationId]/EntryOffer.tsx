"use client";

/**
 * An entry-level application on its first list (docs/admissions.md, step
 * 21a), on the application's page: where the child stands, and while an
 * offered seat is open, for whoever admits children, "The family turned it
 * down…" and, after the family's last day, "Mark it lapsed…", each asked once
 * more. Either withdraws the application, and the seat passes down the
 * waiting list in the next list; a lapse is emailed to the family. Admitting
 * is "Accept and admit…", which shows only while the offer is open. The save
 * lives here, so its hook keeps waking a redraw Next.js 15.5 leaves stuck
 * (useSetupAction, #252).
 */

import { useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { endOffer } from "@/app/actions/entry-offers";
import type { Terms } from "@/lib/terms";
import { applicationCopy } from "./copy";

export default function EntryOffer({
  school,
  applicationId,
  line,
  open,
  lapsable,
  deadline,
  decides,
  terms,
}: {
  school: string;
  applicationId: string;
  /** Where the child stands, as the page words it. */
  line: string;
  open: boolean;
  /** The family's last day has passed. */
  lapsable: boolean;
  deadline: string | null;
  decides: boolean;
  terms: Terms;
}) {
  const words = applicationCopy(terms).offer;
  const action = useSetupAction();
  const [asking, setAsking] = useState<"turned_down" | "lapsed" | null>(null);
  const [note, setNote] = useState("");

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="max-w-[60ch] text-[15px] leading-[1.55] text-text">{line}</p>
      {decides && open && !asking ? (
        <div className="flex flex-wrap gap-2">
          <SecondaryButton type="button" onClick={() => setAsking("turned_down")}>
            {words.turnDown}
          </SecondaryButton>
          {lapsable ? (
            <SecondaryButton type="button" onClick={() => setAsking("lapsed")}>
              {words.lapse}
            </SecondaryButton>
          ) : null}
        </div>
      ) : null}
      {asking ? (
        <div className="flex w-full flex-col gap-3 rounded-md border border-border bg-surface p-4">
          <p className="text-[15px] leading-[1.55] text-text">{asking === "turned_down" ? words.turnDownAsk : words.lapseAsk(deadline ?? "")}</p>
          <TextAreaField id="offer-note" label={words.noteLabel} hint={words.noteHint} value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={2} width="w-full" />
          <div className="flex flex-wrap gap-3">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => endOffer(school, applicationId, asking, null, note), {
                  doneMessage: (r) => `${words.done[asking]}${r.emailedTo ? ` ${words.emailed(r.emailedTo)}` : r.emailFailed ? ` ${words.notEmailed}` : ""}`,
                  onDone: () => {
                    setAsking(null);
                    setNote("");
                  },
                })
              }
            >
              {asking === "turned_down" ? words.turnDownYes : words.lapseYes}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(null)}>
              {words.cancel}
            </TextButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={action.error} done={action.done} />
    </div>
  );
}
