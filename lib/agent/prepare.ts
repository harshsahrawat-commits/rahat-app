/**
 * Preparing a member of staff's replies when they arrive in Rahat
 * (capability 3, R12; the owner's answer 18 of 9 November 2026,
 * docs/communication-plan.md): every question that waits for their reply
 * gets Rahat's draft of it, ready when they open the conversation, and
 * nothing is sent until they press Send. POST /api/rahat/due calls this once
 * per visit, beside the person's due scheduled tasks (./due.ts).
 *
 * For each conversation lib/requests/prepared.ts picks, the newest message
 * first, up to MAX_PREPARED a visit:
 *   - Skip it when a reply card of the person's already waits on it, made
 *     since its last message (they asked Rahat for one themselves), or when
 *     a run with its key was already started (an earlier visit, or another
 *     tab: the key is the conversation, the person and its last message).
 *   - Otherwise run it through the socket under the person's own sign-in
 *     (./socket.ts, `ahead`), as for a question they typed, with only the
 *     tools that read and the reply card, so the run can look things up and
 *     propose the reply, and nothing else. The run's own key makes a second
 *     start at the same moment refuse itself.
 * Runs on arrival ignore the quiet hours, because the person is there.
 *
 * The reads and the run are handed in, so the tests run without a database
 * or a model.
 */

import { PREPARED_WORDS, preparedReplyNote, type ToPrepare } from "@/lib/requests/prepared";
import { keyFrom } from "./due";

/** The request key of a prepared reply: one per conversation, person and last message. */
export function preparedReplyKey(requestId: string, userId: string, lastMessageAt: string): string {
  return keyFrom(`rahat-prepared-reply:${requestId}:${userId}:${new Date(lastMessageAt).toISOString()}`);
}

/** The most replies one visit prepares; any more wait for the next visit. */
export const MAX_PREPARED = 3;

export type PrepareDeps = {
  /** The person's sign-in id, for the keys. */
  userId: string;
  /** The conversations whose reply Rahat prepares, the newest message first (conversationsToPrepare). */
  waiting(): Promise<ToPrepare[]>;
  /** For each conversation, when the person's newest waiting reply card on it was made. */
  replyCards(requestIds: readonly string[]): Promise<Map<string, string>>;
  /** Which of these keys already started a run of the person's. */
  started(keys: readonly string[]): Promise<Set<string>>;
  /** Runs the preparation; answers the run's id, or null when none started (the key had started one). */
  run(job: { conversation: ToPrepare; requestKey: string; words: string; title: string; note: string }): Promise<string | null>;
};

/** What one visit did: how many replies Rahat started preparing. */
export type PrepareOutcome = { prepared: number };

export async function prepareReplies(deps: PrepareDeps): Promise<PrepareOutcome> {
  const waiting = await deps.waiting();
  if (waiting.length === 0) return { prepared: 0 };
  const keyed = waiting.map((c) => ({ c, key: preparedReplyKey(c.id, deps.userId, c.lastMessageAt) }));
  const [cards, started] = await Promise.all([deps.replyCards(waiting.map((c) => c.id)), deps.started(keyed.map((k) => k.key))]);
  const todo = keyed
    .filter(({ c, key }) => {
      if (started.has(key)) return false;
      const made = cards.get(c.id);
      return made === undefined || Date.parse(made) < Date.parse(c.lastMessageAt);
    })
    .slice(0, MAX_PREPARED);
  let prepared = 0;
  for (const { c, key } of todo) {
    const runId = await deps.run({
      conversation: c,
      requestKey: key,
      words: PREPARED_WORDS.question(c.askerName, c.title),
      title: PREPARED_WORDS.chatTitle(c.askerName, c.title),
      note: preparedReplyNote(c),
    });
    if (runId !== null) prepared += 1;
  }
  return { prepared };
}
