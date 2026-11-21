/**
 * What the conversation page says once opening a shared request has tried to
 * claim it (ClaimOnOpen): kept apart from the component so a test reads it.
 * A refusal says why; the person's own claim says they are handling it;
 * someone else's says who is, with the warning. Never "taken" (the owner,
 * 21 November 2026). An answer that names nobody and is not theirs says
 * nothing: nobody is handling it and it did not become theirs, because they
 * asked it themselves (a clerk whose own child's question it is) or it closed
 * a moment before, so there is no colleague to point at.
 */

import type { ClaimResult } from "@/app/actions/requests";
import { MESSAGES_WORDS } from "@/lib/requests/messages";

/** `department` is where it went, as a sentence says it: "the office", "Finance". */
export function claimLine(result: ClaimResult, department: string): { words: string; warn: boolean } | null {
  if (!result.ok) return { words: result.error, warn: true };
  if (result.mine) return { words: MESSAGES_WORDS.conversation.handlingYou(department), warn: false };
  if (result.claimedBy === null) return null;
  return { words: MESSAGES_WORDS.conversation.handlingOther(result.claimedBy), warn: true };
}
