import { undoChange } from "@/lib/agent/card-decide";
import { tapBody } from "@/lib/agent/card-route";
import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { parentTapper } from "@/lib/agent/parent-card-route";

export const runtime = "nodejs";

/**
 * POST /api/parent/rahat/undo — Undo, within 30 minutes, of a note Rahat
 * added to a parent's diary (the Rahat bar, pull request 15). Body
 * `{ schoolId, stepId }`: the school the chat is at and the change step its
 * card shows.
 *
 * As POST /api/rahat/undo on the staff side, but from the parent's own
 * session at a school of their children (lib/agent/parent-card-route.ts):
 * only their own change on the parent side is found, and it is deleted as
 * Delete on My memory deletes it, unless they changed it since. Answers
 * `{ ok: true, undo: "undone" | "changed_since" }`. Refused with words: not a
 * tap (400), signed out (401), no confirmed child at this school (403), a
 * change that has gone or is not theirs (404), one already undone, past its
 * 30 minutes or that cannot be undone (409), too many taps (429), and the
 * school not answering (502).
 */
export async function POST(req: Request) {
  const who = await parentTapper(req, await tapBody(req), "stepId");
  if (!who.ok) return who.response;
  try {
    const answer = await undoChange(who.deps, { stepId: who.id });
    if (!answer.ok) return barJson({ ok: false, error: answer.error }, answer.status);
    return barJson({ ok: true, undo: answer.undo, ...(answer.words ? { words: answer.words } : {}) }, 200);
  } catch (error) {
    console.error("[rahat] a parent's undo failed:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
