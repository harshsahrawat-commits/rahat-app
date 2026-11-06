import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { tapBody, tapper } from "@/lib/agent/card-route";
import { LATER_MS, REMINDER_WORDS } from "@/lib/reminders/view";

export const runtime = "nodejs";

const ACTS = ["done", "later", "stop"] as const;
type Act = (typeof ACTS)[number];

/**
 * POST /api/rahat/reminders/act — Done, "In an hour" or Stop on one of the
 * person's reminders (lib/reminders/view.ts): from the bar across the top of
 * a page, "Waiting for you", the bell, or the Reminders list on Your chats.
 * Body `{ school, reminderId, act }`, act being "done", "later" or "stop".
 *
 * Who is pressing is re-read from their sign-in in that school (tapper, the
 * same check and limit as a tap on a card), and the reminder is changed
 * under that sign-in through rahat_reminder_done(), rahat_reminder_later()
 * or rahat_stop_reminder(), which find only their own (migration
 * 20261106210000). Done finishes a one-off and moves a repeating one to its
 * next time; "In an hour" shows it again an hour from now; Stop ends it for
 * good. Answers `{ ok: true }`. Refused with words: not a press (400),
 * signed out (401), not on this school's staff (403), a reminder that is not
 * theirs (404), one that has finished, for "In an hour" (409), too many
 * presses (429), and the school not answering (502).
 */
export async function POST(req: Request) {
  const body = await tapBody(req);
  const act = ACTS.find((a) => a === body.act);
  if (!act) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);
  const who = await tapper(body, "reminderId");
  if (!who.ok) return who.response;
  const done = await carryOut(who.deps.db, act, who.id);
  if (!done.error) return barJson({ ok: true }, 200);
  if (done.error.hint === "reminder_not_yours") return barJson({ ok: false, error: REMINDER_WORDS.notYours }, 404);
  if (done.error.hint === "reminder_finished") return barJson({ ok: false, error: REMINDER_WORDS.finished }, 409);
  console.error("[rahat] a reminder could not be changed:", done.error.message);
  return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
}

type Db = Extract<Awaited<ReturnType<typeof tapper>>, { ok: true }>["deps"]["db"];

function carryOut(db: Db, act: Act, id: string) {
  if (act === "done") return db.rpc("rahat_reminder_done", { p_id: id });
  if (act === "later") return db.rpc("rahat_reminder_later", { p_id: id, p_until: new Date(Date.now() + LATER_MS).toISOString() });
  return db.rpc("rahat_stop_reminder", { p_id: id });
}
