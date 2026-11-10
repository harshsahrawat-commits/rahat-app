"use client";

/**
 * The office's shared request, opened by a clerk nobody had beaten to it
 * (R4; docs/communication-plan.md, decision 20: "the first clerk to open a
 * request claims it; a second clerk is warned, not locked"). Opening the page
 * takes it, once, after the page has drawn: a page's own reading never
 * changes anything, so the claim is the browser's step, a server action
 * (claimRequest), and the database settles a race between two clerks. Then
 * the line says who has it: "You've taken this for the office.", or the
 * colleague who opened it a moment sooner, with the warning.
 *
 * A claim that fails says so, and nothing else changes: the clerk can still
 * write, and their first answer takes it (reply_to_request()).
 */

import { useEffect, useState } from "react";
import { claimRequest } from "@/app/actions/requests";
import { REQUEST_WORDS } from "@/lib/requests/compose";
import { MESSAGES_WORDS } from "@/lib/requests/messages";

const talk = MESSAGES_WORDS.conversation;

export default function ClaimOnOpen({ school, requestId }: { school: string; requestId: string }) {
  const [said, setSaid] = useState<{ words: string; warn: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    claimRequest(school, requestId)
      .then((result) => {
        if (!live) return;
        if (!result.ok) setSaid({ words: result.error, warn: true });
        else if (result.mine) setSaid({ words: talk.tookIt, warn: false });
        else setSaid({ words: talk.takenByOther(result.claimedBy ?? MESSAGES_WORDS.aColleague), warn: true });
      })
      .catch(() => {
        if (live) setSaid({ words: REQUEST_WORDS.errors.tryAgain, warn: true });
      });
    return () => {
      live = false;
    };
  }, [school, requestId]);

  return (
    <div aria-live="polite" className="mt-3 min-h-[24px] max-w-[860px]">
      {said ? (
        <p className={said.warn ? "rounded-md border border-edge bg-surface px-4 py-2.5 text-[15px] text-text" : "text-[15px] text-text"}>{said.words}</p>
      ) : null}
    </div>
  );
}
