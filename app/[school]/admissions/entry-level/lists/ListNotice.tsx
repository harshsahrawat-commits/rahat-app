"use client";

/**
 * A published list going up for everyone (docs/admissions.md, steps 17 and
 * 21b): the day it is up on the school's public admissions page, and the
 * email that tells each family its child's place. Publishing sends the email
 * when the day has come; otherwise whoever admits children sends it from here
 * that day, asked once more, since it goes once. The admin admits children
 * too (#1025). The save lives here, so its hook keeps waking a redraw Next.js
 * 15.5 leaves stuck (useSetupAction, #252).
 */

import { useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { emailListFamilies } from "@/app/actions/entry-lists";
import type { Terms } from "@/lib/terms";
import { listsCopy } from "./copy";

export default function ListNotice({
  school,
  listId,
  day,
  isUp,
  notice,
  decides,
  terms,
}: {
  school: string;
  listId: string;
  /** The first list's day, as the page writes it. */
  day: string;
  /** Its day has come, in India. */
  isUp: boolean;
  /** Sent ("at" set, with the counts), going (started in the last fifteen minutes), or not yet. */
  notice: { state: "sent"; sent: number; failed: number; at: string } | { state: "going" } | { state: "none" };
  decides: boolean;
  terms: Terms;
}) {
  const words = listsCopy(terms).goingUp;
  const action = useSetupAction();
  const [asking, setAsking] = useState(false);

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{isUp ? words.up(day) : words.waiting(day)}</p>
      {isUp && notice.state === "sent" ? <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.sent(notice.sent, notice.failed, notice.at)}</p> : null}
      {isUp && notice.state === "going" ? <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.going}</p> : null}
      {isUp && notice.state === "none" && !decides ? <p className="max-w-[60ch] text-[15px] leading-[1.5] text-muted">{words.notYet}</p> : null}
      {isUp && notice.state === "none" && decides ? (
        !asking ? (
          <PrimaryButton type="button" onClick={() => setAsking(true)}>
            {words.button}
          </PrimaryButton>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-edge bg-bg p-4">
            <p className="text-[18px] text-text">{words.ask}</p>
            <div className="flex flex-wrap items-center gap-3">
              <PrimaryButton
                type="button"
                busy={action.pending}
                onClick={() =>
                  action.run(() => emailListFamilies(school, listId), {
                    // Sent, the page redraws with how many it reached; only "someone sent it already" needs saying.
                    doneMessage: (r) => (r.notice === "done" ? words.already : ""),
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
        )
      ) : null}
      <FormMessage error={action.error} done={action.done} />
    </div>
  );
}
