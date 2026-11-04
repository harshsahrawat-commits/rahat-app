/**
 * A chat with Rahat as the bar and the panel draw it (the Rahat bar, pull
 * request 6): each turn is one question and Rahat's answer to it. The bar
 * shows the last turn; the panel beside the page shows them all. A chat
 * read back from its records (lib/agent/chat-read.ts, when the panel opens
 * again after the page changed) becomes turns here, so a chat looks the same
 * whether it was just asked or read back.
 *
 * Shared by the browser and the server, so it imports nothing.
 */

export type Turn = {
  words: string;
  /** Rahat's words so far. */
  text: string;
  /** The line Rahat shows in place of, or after, its words. */
  notice: string | null;
  /** Why the question went unanswered, in words. */
  error: string | null;
  /** The question needs a new chat: the bar offers "Ask in a new chat". */
  needsNewChat: boolean;
  /** The page Rahat is opening. */
  opening: string | null;
  /** The answer broke off because the page was left before it came. */
  stopped: boolean;
};

/** One message of a chat as its read sends it. */
export type ShownMessage = { author: "person" | "rahat"; body: string; stopped: boolean };

/** A chat as its read sends it: its name and its messages in order. */
export type ShownChat = { id: string; title: string; messages: ShownMessage[] };

export function newTurn(words: string): Turn {
  return { words, text: "", notice: null, error: null, needsNewChat: false, opening: null, stopped: false };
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
  }
  return turns;
}
