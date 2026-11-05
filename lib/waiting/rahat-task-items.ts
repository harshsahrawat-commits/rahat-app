/**
 * A scheduled task's answer, as an item of "For your information" (the Rahat
 * bar, step 16b; docs/rahat-bar.md, decision 17): when Rahat ran one of the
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

/** A line of dashes, stars or underscores that only draws a rule. */
const RULE = /^[-*_]{3,}$/;

/** A list item's bullet or number: "- ", "* ", "• ", "2. ", "3) ". */
const LIST_MARK = /^(?:[-*+•]|\d{1,3}[.)])\s+/;

/** The answer's lines that hold words, trimmed, without the lines that only draw a rule. */
function wordLines(answer: string): string[] {
  return answer
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !RULE.test(l));
}

/** A line as plain words: no heading marks, list bullets, bold, code marks or link addresses. */
function plain(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s*/, "")
    .replace(LIST_MARK, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A line's first sentence: it ends at . ! or ? before a space, so "4-A" and "6.5" stay whole. */
function sentenceOf(line: string): string {
  const end = /[.!?](?=\s|$)/.exec(line);
  return end ? line.slice(0, end.index + 1) : line;
}

/** Words cut to fit one line of the item, at a word, with an ellipsis. */
function fit(words: string): string {
  if (words.length <= SHOWN) return words;
  const cut = words.slice(0, SHOWN - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > SHOWN / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * A line that ends in a colon, followed by the list it introduces, in one line
 * of plain words: "Section 4-A has 3 children: Aarav, Diya and Kabir", or
 * "Aarav, Diya and 3 more" when they don't all fit (#608). Items that hold a
 * comma themselves ("Aarav Mehta, 4 days") are kept apart with semicolons.
 */
function withList(lead: string, items: string[]): string {
  const sep = items.some((i) => i.includes(",")) ? "; " : ", ";
  const and = sep === "; " ? "; and " : " and ";
  for (let shown = items.length; shown >= 1; shown--) {
    const more = items.length - shown;
    const named = items.slice(0, shown);
    const words =
      more > 0
        ? `${named.join(sep)}${and}${more} more`
        : named.length === 1
          ? named[0]
          : `${named.slice(0, -1).join(sep)}${and}${named[named.length - 1]}`;
    const line = `${lead} ${words}`;
    if (line.length <= SHOWN) return line;
  }
  return fit(`${lead} ${items.join(sep)}`);
}

/**
 * The answer's first sentence, cut to fit one line of the item: "3 tests still
 * have missing marks." A first line that ends in a colon carries on with what
 * it introduces, so the item never stops at "has 3 children:" (#608): the list
 * that follows, or the next line's first sentence.
 */
export function firstSentence(answer: string): string {
  const [first, ...rest] = wordLines(answer);
  if (!first) return "";
  const sentence = sentenceOf(plain(first));
  if (!sentence.endsWith(":") || rest.length === 0) return fit(sentence);
  const items: string[] = [];
  for (const line of rest) {
    if (!LIST_MARK.test(line)) break;
    const item = plain(line).replace(/[.,;:]+$/, "");
    if (item) items.push(item);
  }
  if (items.length > 0) return withList(sentence, items);
  if (LIST_MARK.test(rest[0])) return fit(sentence);
  return fit(`${sentence} ${sentenceOf(plain(rest[0]))}`);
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
