"use client";

/**
 * Asks Rahat to write its plan for a long leave (app/api/leave/plan/route.ts):
 * by itself when none is written yet, and by the button when the last one
 * failed or something it was made from has changed. Until it is written, the
 * page below shows the plan by the school's rules, which can be applied
 * meanwhile: the asking is a request of its own, so nothing on the page waits
 * for it. Once it answers, the page reads again and says what became of it.
 */

import { useEffect, useRef, useState } from "react";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { SecondaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";
import { NO_ANSWER } from "../../admin/ui/useSetupAction";
import { LEAVE_COPY } from "../copy";

const R = LEAVE_COPY.plan.rahat;

type Props = {
  slug: string;
  staffId: string;
  startsOn: string;
  atOnce: boolean;
  again: boolean;
  /** The page above says already that Rahat couldn't write it. */
  saidFailed: boolean;
  /** The page above says already that Rahat is writing it. */
  saidWriting: boolean;
  /** The plan on the page is Rahat's own, which stays until the new one is ready. */
  shown: boolean;
  /** Rahat is writing one now, asked for here or by someone else. */
  beingWritten: boolean;
};

/** How often a page whose plan someone else asked for looks whether it is written. */
const LOOK_AGAIN_MS = 5_000;

export default function WritePlan({ slug, staffId, startsOn, atOnce, again, saidFailed, saidWriting, shown, beingWritten }: Props) {
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useRefreshPage();
  const asked = useRef(false);
  const write = async () => {
    setWriting(true);
    setError(null);
    let said: string | null = NO_ANSWER;
    try {
      const res = await fetch("/api/leave/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ school: slug, staffId, startsOn }) });
      const answer = (await res.json()) as { ok?: boolean; error?: string };
      said = answer.ok ? null : (answer.error ?? NO_ANSWER);
    } catch {
      // The request never came back: said beside the button, never as the app's error page.
    }
    setError(said);
    // Written: "writing" stays until the page has read the new plan, which draws this afresh (its key in RahatPart).
    if (said !== null) setWriting(false);
    refresh();
  };
  useEffect(() => {
    if (!atOnce || asked.current) return;
    asked.current = true;
    void write();
    // Once, as the page opens: `write` is made anew on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atOnce]);
  // Asked for from another tab, or by a colleague: nothing answers here, so the page is read again until it is written or
  // given up (after five minutes, readRahatPlan()).
  useEffect(() => {
    if (!beingWritten || writing) return;
    const timer = setInterval(refresh, LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [beingWritten, writing, refresh]);
  // The first asking can fail before anything is recorded: the page then still has none written, so the button stands here.
  const failedAtOnce = atOnce && error !== null;
  if (writing || (atOnce && !failedAtOnce)) {
    return (
      <div className="mt-2" role="status">
        {saidWriting ? null : <p className="text-[16px] leading-[1.5] text-text">{shown ? R.writingAgain : R.writing}</p>}
      </div>
    );
  }
  if (!again && !failedAtOnce) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <SecondaryButton type="button" onClick={() => void write()}>
        {R.again}
      </SecondaryButton>
      <FormMessage error={saidFailed ? null : error} />
    </div>
  );
}
