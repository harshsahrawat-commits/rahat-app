/**
 * A chat with Rahat as the bar, the panel and "Your chats" draw it (the
 * Rahat bar, pull requests 6 and 7): each turn is one question and Rahat's
 * answer to it. The bar shows the last turn; the panel beside the page and
 * the Your chats page show them all. A chat read back from its records
 * (lib/agent/chat-read.ts) becomes turns here, so a chat looks the same
 * whether it was just asked or read back.
 *
 * Shared by the browser and the server, so it imports nothing that runs
 * only on the server.
 */

import type { ShownCard } from "./cards";
import type { PageLink } from "./tools/shape";

export type Turn = {
  words: string;
  /** Rahat's words so far. */
  text: string;
  /** The line Rahat shows in place of, or after, its words. */
  notice: string | null;
  /** Why the question went unanswered, in words. */
  error: string | null;
  /** The page Rahat is opening. */
  opening: string | null;
  /** The answer broke off because the page was left before it came. */
  stopped: boolean;
  /** The cards Rahat proposed in this answer, shown under its words. */
  cards: ShownCard[];
  /** Buttons to the person's own pages a read made, under the answer (socket.ts). */
  links: PageLink[];
  /** Claude broke off and the backup carries on: ROADBLOCK shows until its words come (socket.ts). */
  roadblock: boolean;
  /** What Rahat is doing while it reads, shown until its next words come ("Reading 4-A's register for today…"); null when it is not reading. */
  doing: string | null;
};

/** One message of a chat as its read sends it. */
export type ShownMessage = { author: "person" | "rahat"; body: string; stopped: boolean; cards?: ShownCard[]; links?: PageLink[] };

/** A chat as its read sends it: its name, its school, when it started, and its messages in order. */
export type ShownChat = { id: string; title: string; schoolId: string; startedAt: string; messages: ShownMessage[] };

/** A chat in the Your chats list: named from its first question, at the school it was asked in. */
export type ChatRow = { id: string; title: string; schoolId: string; lastMessageAt: string };

/** A chat's title, from its first question: one line of at most 120 characters (rahat_chats.title). */
export function titleFrom(words: string): string {
  const line = words.replace(/\s+/g, " ").trim();
  if (line.length <= 120) return line;
  const cut = line.slice(0, 119);
  const space = cut.lastIndexOf(" ");
  return `${(space > 60 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Whether a button under an answer leaves the person on the page they are
 * on, only moving to a spot on it ("Open Aarav's results" asked on Aarav's
 * own page, /parent/children/…#results): the bar, over the page, then
 * closes, so the spot is not left under it. A button to another page needs
 * nothing, since the page goes.
 */
export function staysOnPage(href: string, here: string): boolean {
  try {
    const now = new URL(here);
    const to = new URL(href, now);
    return to.origin === now.origin && to.pathname === now.pathname && to.search === now.search;
  } catch {
    return false;
  }
}

export function newTurn(words: string): Turn {
  return { words, text: "", notice: null, error: null, opening: null, stopped: false, cards: [], links: [], roadblock: false, doing: null };
}

/**
 * The turns of a chat read back. Rahat's message goes with the question
 * before it; Rahat's words, or the line it showed instead, are its text, as
 * the socket stored them (lib/agent/socket.ts).
 */
export function turnsFrom(messages: readonly ShownMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const m of messages) {
    if (m.author === "person") {
      turns.push(newTurn(m.body));
      continue;
    }
    const last = turns.at(-1);
    if (!last) continue;
    last.text = last.text.length > 0 ? `${last.text}\n\n${m.body}` : m.body;
    last.stopped = last.stopped || m.stopped;
    if (m.cards) last.cards = [...last.cards, ...m.cards];
    if (m.links) last.links = [...last.links, ...m.links];
  }
  return turns;
}
