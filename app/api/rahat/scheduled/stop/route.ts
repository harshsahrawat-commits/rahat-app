import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { tapBody, tapper } from "@/lib/agent/card-route";
import { SCHEDULED_WORDS } from "@/lib/agent/scheduled-view";

export const runtime = "nodejs";

/**
 * POST /api/rahat/scheduled/stop — Stop on the scheduled tasks view of Your
 * chats (the Rahat bar, step 16): the person's own press, for good. Body
 * `{ school, taskId }`.
 *
 * Who is pressing is re-read from their sign-in in that school (tapper, the
 * same check and limit as a tap on a card), and the task is stopped under
 * that sign-in through rahat_stop_task(), which finds only their own.
 * Answers `{ ok: true }`. Refused with words: not a press (400), signed out
 * (401), not on this school's staff (403), a task that is not theirs (404),
 * one already stopped (409), too many presses (429), and the school not
 * answering (502).
 */
export async function POST(req: Request) {
  const who = await tapper(await tapBody(req), "taskId");
  if (!who.ok) return who.response;
  const done = await who.deps.db.rpc("rahat_stop_task", { p_task: who.id });
  if (!done.error) return barJson({ ok: true }, 200);
  if (done.error.hint === "rahat_not_yours") return barJson({ ok: false, error: SCHEDULED_WORDS.notYours }, 404);
  if (done.error.hint === "rahat_task_stopped") return barJson({ ok: false, error: SCHEDULED_WORDS.alreadyStopped }, 409);
  console.error("[rahat] a scheduled task could not be stopped:", done.error.message);
  return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
}
