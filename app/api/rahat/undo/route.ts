import { undoChange } from "@/lib/agent/card-decide";
import { tapBody, tapper } from "@/lib/agent/card-route";
import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";

export const runtime = "nodejs";

/**
 * POST /api/rahat/undo — Undo, within 30 minutes, of a change Rahat carried
 * out for a member of staff (docs/rahat-bar.md, decision 2; the Rahat bar, pull
 * request 8). Body `{ school, stepId }`: the school in the address and the
 * change step its card shows.
 *
 * Who is tapping is re-read from their sign-in in that school, and the step
 * is read under it, so only their own change is undone, through the
 * screen's own action (lib/agent/card-decide.ts). Answers `{ ok: true, undo:
 * "undone" | "changed_since" }`: put back, or left as it is because it was
 * changed since; with `words` when the undo has a line of its own to say for
 * this tap (a correction email that went or could not go). Refused with words: not a tap (400), signed out (401), not
 * on this school's staff (403), a change that has gone or is not theirs
 * (404), one already undone, past its 30 minutes or that cannot be undone
 * (409), too many taps (429), and the school not answering (502).
 */
export async function POST(req: Request) {
  const who = await tapper(await tapBody(req), "stepId");
  if (!who.ok) return who.response;
  try {
    const answer = await undoChange(who.deps, { stepId: who.id });
    if (!answer.ok) return barJson({ ok: false, error: answer.error }, answer.status);
    return barJson({ ok: true, undo: answer.undo, ...(answer.words ? { words: answer.words } : {}) }, 200);
  } catch (error) {
    console.error("[rahat] an undo failed:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
