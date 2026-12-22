"use client";

/**
 * One scheduled task in the scheduled tasks view of Your chats (the Rahat
 * bar, step 16): its name, when it runs in words, what Rahat does each time,
 * its next run, its last run with a link to the chat it wrote in, and Stop.
 * Stop asks first ("Stop it for good?"), since a stopped task can't be
 * started again, then asks POST /api/rahat/scheduled/stop under the person's
 * own sign-in. A stopped task says the day it stopped. A task that follows
 * a skill names it, or says the skill is no longer in use, in which case
 * Rahat stops it at its next time instead of running it.
 */

import { useState } from "react";
import { dateWords } from "@/lib/agent/schedule";
import { SCHEDULED_WORDS, type ShownTask } from "@/lib/agent/scheduled-view";
import { todayInIndia } from "@/lib/attendance/register";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { BUTTON, PLAIN } from "./rahat-card";
import { useRefreshPage } from "./use-refresh-page";

export function TaskRow({ task: given, school, chatHref }: { task: ShownTask; school: string; chatHref: (chatId: string) => string }) {
  const refresh = useRefreshPage();
  const [task, setTask] = useState(given);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  async function stop() {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    let status = 0;
    let answer: Record<string, unknown> | null = null;
    try {
      const res = await fetch("/api/rahat/scheduled/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ school, taskId: task.id }),
      });
      status = res.status;
      answer = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    } catch {
      status = 0;
    }
    setBusy(false);
    setAsking(false);
    if ((status === 200 && answer?.ok === true) || status === 409) {
      setTask({ ...task, nextRun: null, stoppedOn: dateWords(todayInIndia()) });
      if (status === 409) setSaid(SCHEDULED_WORDS.alreadyStopped);
      refresh();
      return;
    }
    setSaid(typeof answer?.error === "string" ? answer.error : BAR_WORDS.unreachable);
  }

  const stopped = task.stoppedOn !== null;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[18px] font-semibold leading-[1.4]">{task.title}</p>
        <p className="text-[15px] font-medium">{task.when}</p>
        <p className="text-[15px] leading-[1.5]">{task.words}</p>
        {task.skill ? <p className="text-[15px]">{SCHEDULED_WORDS.follows(task.skill)}</p> : null}
        {task.skillGone ? <p className="text-[15px] text-muted">{SCHEDULED_WORDS.skillGone}</p> : null}
        {task.skillWaits ? <p className="text-[15px] text-muted">{SCHEDULED_WORDS.skillWaits}</p> : null}
        {stopped ? (
          <p className="text-[15px] text-muted">{SCHEDULED_WORDS.stoppedOn(task.stoppedOn!)}</p>
        ) : task.skillGone || task.skillWaits ? null : (
          <p className="text-[15px] text-muted">
            {SCHEDULED_WORDS.next} {task.nextRun ?? SCHEDULED_WORDS.noNext}
          </p>
        )}
        {task.lastRun ? (
          <p className="text-[15px] text-muted">
            {SCHEDULED_WORDS.last} {task.lastRun}
            {task.lastChatId ? (
              <>
                {" · "}
                <a href={chatHref(task.lastChatId)} className="font-medium text-primary underline underline-offset-4">
                  {SCHEDULED_WORDS.openChat}
                </a>
              </>
            ) : null}
          </p>
        ) : null}
        {asking && !stopped ? <p className="pt-1 text-[15px]">{SCHEDULED_WORDS.sure}</p> : null}
        {busy ? (
          <p role="status" className="text-[15px] text-muted">
            {SCHEDULED_WORDS.stopping}
          </p>
        ) : null}
        {said ? (
          <p role="alert" className="text-[15px]">
            {said}
          </p>
        ) : null}
      </div>
      {stopped ? null : asking ? (
        <div className="flex shrink-0 gap-3">
          <button type="button" onClick={() => void stop()} disabled={busy} className={`${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`}>
            {SCHEDULED_WORDS.stopIt}
          </button>
          <button type="button" onClick={() => setAsking(false)} disabled={busy} className={PLAIN}>
            {SCHEDULED_WORDS.keep}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)} aria-label={SCHEDULED_WORDS.stopLabel(task.title)} className={`${PLAIN} shrink-0`}>
          {SCHEDULED_WORDS.stop}
        </button>
      )}
    </li>
  );
}
