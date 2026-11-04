import { decideCard } from "@/lib/agent/card-decide";
import { tapBody } from "@/lib/agent/card-route";
import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { parentTapper } from "@/lib/agent/parent-card-route";

export const runtime = "nodejs";

/**
 * POST /api/parent/rahat/card — a parent's Approve or Decline on one of
 * Rahat's cards: a note for their own diary (the Rahat bar, pull request
 * 15). Body `{ schoolId, cardId, decision: "approve" | "decline", final? }`:
 * the school the chat is at, the card, and for an Approve after Edit the
 * version the parent approved (left out, the proposal as it was).
 *
 * As POST /api/rahat/card on the staff side, but from the parent's own
 * session (cookie or token) at a school of their children
 * (lib/agent/parent-card-route.ts); the card is found, decided and carried
 * out under that session through the diary's own save (lib/agent/
 * card-decide.ts). Answers `{ ok: true, card, words }`. Refused with words:
 * a body that is not a tap or a version the change cannot take (400),
 * signed out (401), no confirmed child at this school (403), a card that has
 * gone or is not theirs (404), already decided or no longer carried out by
 * Rahat (409), expired (410), too many taps (429), and the school not
 * answering (502).
 */
export async function POST(req: Request) {
  const body = await tapBody(req);
  const decision = body.decision;
  const final = body.final === undefined || body.final === null ? null : body.final;
  if ((decision !== "approve" && decision !== "decline") || (final !== null && (typeof final !== "object" || Array.isArray(final)))) {
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);
  }
  const who = await parentTapper(req, body, "cardId");
  if (!who.ok) return who.response;
  try {
    const answer = await decideCard(who.deps, { cardId: who.id, decision, final: final as Record<string, unknown> | null });
    if (!answer.ok) return barJson({ ok: false, error: answer.error }, answer.status);
    return barJson({ ok: true, card: answer.card, words: answer.words }, 200);
  } catch (error) {
    console.error("[rahat] a parent's card tap failed:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
