import { decideCard } from "@/lib/agent/card-decide";
import { tapBody, tapper } from "@/lib/agent/card-route";
import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";

export const runtime = "nodejs";

/**
 * POST /api/rahat/card — a member of staff's Approve or Decline on one of
 * Rahat's cards (the Rahat bar, pull request 8; docs/rahat-bar.md, decision 2).
 * Body `{ school, cardId, decision: "approve" | "decline", final? }`: the
 * school in the address, the card, and for an Approve after Edit the version
 * the person approved (left out, the proposal as it was).
 *
 * Who is tapping is re-read from their sign-in in that school; the card is
 * found, decided and carried out under that same sign-in
 * (lib/agent/card-decide.ts), so only their own waiting card is, and the
 * change goes through the screen's own action. Answers `{ ok: true, card,
 * words }`: the card as it stands now, and, when it could not be carried
 * out, why in words. Refused with words: a body that is not a tap or a
 * version the change cannot take (400), signed out (401), not on this
 * school's staff (403), a card that has gone or is not theirs (404),
 * already decided or no longer carried out by Rahat (409), expired (410),
 * too many taps (429), and the school not answering (502).
 */
export async function POST(req: Request) {
  const body = await tapBody(req);
  const decision = body.decision;
  const final = body.final === undefined || body.final === null ? null : body.final;
  if ((decision !== "approve" && decision !== "decline") || (final !== null && (typeof final !== "object" || Array.isArray(final)))) {
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);
  }
  const who = await tapper(body, "cardId");
  if (!who.ok) return who.response;
  try {
    const answer = await decideCard(who.deps, { cardId: who.id, decision, final: final as Record<string, unknown> | null });
    if (!answer.ok) return barJson({ ok: false, error: answer.error }, answer.status);
    return barJson({ ok: true, card: answer.card, words: answer.words }, 200);
  } catch (error) {
    console.error("[rahat] a card tap failed:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
