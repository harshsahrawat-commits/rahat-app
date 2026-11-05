/**
 * A scheduled task's answer, as an item of "For your information" (the Rahat
 * bar, step 16b; the agent plan, decision 17): when Rahat ran one of the
 * person's tasks on their arrival (lib/agent/due.ts), its answer waits on the
 * home page and in the bell's list, tagged "From Rahat": the task's name and
 * the answer's first sentence, opening the chat with the whole answer. One
 * Rahat's clock ran while they were away (step 18a) says so, and when.
 *
 * Only the final answer shows, never the steps. A run that proposed a card
 * makes no item here, because the card already waits in "Waiting for you"
 * (./rahat-card-items.ts). An item shows for 7 days from the run, or until the
 * person clears it; its key is the run's, so clearing one leaves the next
 * week's run to show.
 *
 * Pure: no Supabase, no React.
 */

import { preparedAway } from "@/lib/agent/cards";
import type { InfoItem } from "./information";

/** How long a task's answer stays on the home page, in days (the steps 16-18 plan). */
export const TASK_RESULT_DAYS = 7;

export const RAHAT_TASK_ITEM_COPY = {
  action: "Open the chat",
  /** When the chat holds no words to show: the answer was only a card, or the run ended before writing. */
  noWords: "Rahat ran this task. Open the chat to see it.",
} as const;

/** One of the person's scheduled runs that ended, as lib/agent/scheduled-read.ts reads it. */
export type TaskResult = {
  runId: string;
  chatId: string;
  /** The chat's title, which is the task's name. */
  title: string;
  /** Rahat's last message in that run, as written. */
  answer: string;
  endedAt: string;
  /** When Rahat's clock started the run, for one it made while the person was away (step 18a); null for one made on their arrival. */
  awayAt: string | null;
};

/** How much of the answer the item shows. */
const SHOWN = 140;

/** The answer's first line as plain words: no heading marks, list bullets, bold, code marks or link addresses. */
function plainFirstLine(answer: string): string {
  const line = answer
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !/^[-*_]{3,}$/.test(l));
  if (!line) return "";
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s*/, "")
    .replace(/^(?:[-*+]|\d+[.)])\s+/, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The answer's first sentence, cut to fit one line of the item: "3 tests still have missing marks." */
export function firstSentence(answer: string): string {
  const line = plainFirstLine(answer);
  // A sentence ends at . ! or ? before a space, so "4-A" and "6.5" stay whole.
  const end = /[.!?](?=\s|$)/.exec(line);
  const sentence = end ? line.slice(0, end.index + 1) : line;
  if (sentence.length <= SHOWN) return sentence;
  const cut = sentence.slice(0, SHOWN - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > SHOWN / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function rahatTaskItem(slug: string, r: TaskResult, now: Date = new Date()): InfoItem {
  const said = firstSentence(r.answer);
  return {
    key: `rahat-task:${r.runId}`,
    what: `${r.title}: ${said || RAHAT_TASK_ITEM_COPY.noWords}`,
    // "Prepared while you were away, today at 3:00 pm" for a run Rahat's clock made (the Rahat bar, step 18a).
    detail: r.awayAt ? preparedAway(r.awayAt, now) : null,
    arrivedAt: r.endedAt,
    href: `/${slug}/chats?chat=${encodeURIComponent(r.chatId)}`,
    action: RAHAT_TASK_ITEM_COPY.action,
    fromRahat: true,
  };
}
