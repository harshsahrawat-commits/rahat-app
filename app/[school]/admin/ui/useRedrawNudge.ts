"use client";

/**
 * Wakes a page whose redraw got stuck after a save, in Next.js 15.5 (#252,
 * vercel/next.js#98303): the server's reply arrives complete, but on a long
 * page React misses the signal to show it, so the page keeps its old content
 * and the buttons stay busy until a reload. Any update on the page wakes it,
 * so once a save has answered and its transition is still pending, this
 * nudges the page every 0.2 seconds, for at most 30 seconds.
 *
 * Every save that runs a server action in a transition and lets the action
 * revalidate the page uses it (useSetupAction, the memory note box and note
 * buttons), and so does reading the page again after a tap on one of
 * Rahat's cards (components/app/use-refresh-page.ts, #568), and so does
 * moving between remarks on a child's remark page (remarks/NudgedLink.tsx).
 * Naming a teacher for a day saves outside a transition, so it nudges until
 * its list arrives instead (NameATeacher.tsx). Remove it with the move to
 * Next.js 16 (#252).
 */

import { useEffect, useState } from "react";

const NUDGE_EVERY_MS = 200;
const NUDGE_FOR_MS = 30_000;

/**
 * `pending`: the save's transition is still running. `answered`: the server
 * action has answered. Set it right after the action's await: React does not
 * count an update made after an await as part of the transition, so it is
 * not held up with the stuck redraw.
 */
export function useRedrawNudge(pending: boolean, answered: boolean) {
  const [, nudge] = useState(0);

  useEffect(() => {
    if (!pending || !answered) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > NUDGE_FOR_MS) clearInterval(timer);
      else nudge((n) => n + 1);
    }, NUDGE_EVERY_MS);
    return () => clearInterval(timer);
  }, [pending, answered]);
}
