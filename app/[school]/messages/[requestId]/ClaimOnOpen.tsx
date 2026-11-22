"use client";

/**
 * A department's request (the office's included), opened by someone in the
 * department nobody had beaten to it (R4; docs/departments.md: whoever opens
 * it first is handling it, with no button to press, by the owner's decision
 * of 21 November 2026; anyone else is warned, not locked). Opening the page
 * makes it theirs, once, after the page has drawn: a page's own reading never
 * changes anything, so the claim is the browser's step, a server action
 * (claimRequest), and the database settles a race between two people. Then
 * the line says who is handling it: "You're handling this for Finance.", or
 * the colleague who opened it a moment sooner, with the warning, or nothing
 * when nobody is and it did not become theirs (they asked it themselves, or
 * it closed a moment before; claim-line.ts).
 *
 * A claim that fails says so, and nothing else changes: they can still
 * write, and their first answer makes it theirs (reply_to_request()).
 *
 * The one exception: the person has just put it back for the others ("Back
 * to the others", HandingControls) and the page is on its way to Messages.
 * Then it claims nothing (released.ts).
 */

import { useEffect, useState } from "react";
import { claimRequest } from "@/app/actions/requests";
import { REQUEST_WORDS } from "@/lib/requests/compose";
import { claimLine } from "./claim-line";
import { justReleased } from "./released";

export default function ClaimOnOpen({ school, requestId, department }: { school: string; requestId: string; department: string }) {
  const [said, setSaid] = useState<{ words: string; warn: boolean } | null>(null);

  useEffect(() => {
    if (justReleased(requestId)) return;
    let live = true;
    claimRequest(school, requestId)
      .then((result) => {
        if (!live) return;
        setSaid(claimLine(result, department));
      })
      .catch(() => {
        if (live) setSaid({ words: REQUEST_WORDS.errors.tryAgain, warn: true });
      });
    return () => {
      live = false;
    };
  }, [school, requestId, department]);

  return (
    <div aria-live="polite" className="mt-3 min-h-[24px] max-w-[860px]">
      {said ? (
        <p className={said.warn ? "rounded-md border border-edge bg-surface px-4 py-2.5 text-[15px] text-text" : "text-[15px] text-text"}>{said.words}</p>
      ) : null}
    </div>
  );
}
