"use client";

/**
 * On a department's open message (D4, part two; docs/departments.md): "Hand
 * to", for the department's head and the admin, which gives it to someone
 * else in the department today (handRequest, over hand_request()); and "Back
 * to the others", for whoever is handling it, its head and the admin, which
 * lets it go for anyone in the department to pick up (releaseRequest, over
 * release_request()). The database checks both again and says a refusal in
 * words.
 *
 * After "Hand to" the page loads afresh and says who is handling it now.
 * After "Back to the others" the browser goes to "Nobody handling yet"
 * instead: this page would make the person handle it again, since opening a
 * message nobody is handling does (ClaimOnOpen). A note in the tab's session
 * storage tells ClaimOnOpen not to, should this page draw once more on the
 * way out. A plain load, as everywhere on Messages (#252).
 */

import { useId, useState, useTransition } from "react";
import { handRequest, releaseRequest } from "@/app/actions/requests";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import type { DepartmentPerson } from "@/lib/requests/read";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { FormMessage, SelectField } from "../../admin/ui/fields";
import { clearReleased, markReleased } from "./released";

const talk = MESSAGES_WORDS.conversation;

export default function HandingControls({
  school,
  requestId,
  department,
  people,
  canHand,
  canRelease,
  holdsIt,
}: {
  school: string;
  requestId: string;
  /** The department inside a sentence: "the office", "Finance". */
  department: string;
  /** Who "Hand to" offers: the department's people today, its asker and whoever has it left out. */
  people: readonly DepartmentPerson[];
  canHand: boolean;
  canRelease: boolean;
  /** Whether the person is the one handling it, for the words beside "Back to the others". */
  holdsIt: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [to, setTo] = useState("");
  const [error, setError] = useState<{ where: "hand" | "release"; words: string } | null>(null);
  const id = useId();

  function hand() {
    if (!to) {
      setError({ where: "hand", words: talk.handChoose });
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await handRequest(school, requestId, to);
      if (!result.ok) {
        setError({ where: "hand", words: result.error });
        return;
      }
      window.location.assign(`/${school}/messages/${encodeURIComponent(requestId)}`);
    });
  }

  function release() {
    setError(null);
    startTransition(async () => {
      markReleased(requestId);
      const result = await releaseRequest(school, requestId);
      if (!result.ok) {
        clearReleased(requestId);
        setError({ where: "release", words: result.error });
        return;
      }
      window.location.assign(`/${school}/messages?view=waiting`);
    });
  }

  if (!canHand && !canRelease) return null;
  return (
    <div className="mt-4 flex max-w-[860px] flex-wrap items-end gap-x-10 gap-y-4 rounded-md border border-border bg-surface px-5 py-4">
      {canHand ? (
        people.length > 0 ? (
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              id={`${id}-to`}
              label={talk.handTo}
              hint={talk.handToHint(department)}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              disabled={pending}
            >
              <option value="">{talk.handChoose}</option>
              {people.map((p) => (
                <option key={p.staffId} value={p.staffId}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <PrimaryButton type="button" busy={pending} onClick={hand}>
              {talk.handOver}
            </PrimaryButton>
            {error?.where === "hand" ? <FormMessage error={error.words} /> : null}
          </div>
        ) : (
          <p className="text-[15px] text-muted">{talk.handNobody(department)}</p>
        )
      ) : null}
      {canRelease ? (
        <div className="flex max-w-[420px] flex-col items-start gap-2">
          <p className="text-[15px] leading-[1.5] text-muted">{talk.backHint(department, holdsIt)}</p>
          <SecondaryButton type="button" busy={pending} onClick={release}>
            {talk.backToOthers}
          </SecondaryButton>
          {error?.where === "release" ? <FormMessage error={error.words} /> : null}
        </div>
      ) : null}
    </div>
  );
}
