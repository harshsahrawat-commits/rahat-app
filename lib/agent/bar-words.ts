/**
 * The words the Rahat bar shows, and the one rule it shares with the socket
 * (the longest question), with nothing that runs only on the server, so the
 * box in the browser and the socket on the server read the same lines (docs/rahat-bar.md,
 * section 2; the Rahat bar plan, answers 7
 * and S). Rahat is never called an agent, an assistant or a bot on screen
 * (the owner, 17 October 2026).
 */

/**
 * When Claude does not answer (its service is down, overloaded or
 * unreachable, or a fault in Rahat). Rahat has no backup model since the
 * owner's decision of 10 November 2026, so this is the line for any outage
 * of Claude's. The owner's words of 5 November 2026, in place of "Rahat
 * can't answer right now. Everything else works.", which the owner found would
 * breed fear and distrust: say it with optimism.
 */
export const CANT_ANSWER = "Rahat is taking longer than usual. Please ask again in a minute.";
export const STOPPED = "This took longer than it should, so Rahat stopped. Try asking in smaller steps.";

/** The longest question a person can type (`rahat_messages`, a person's body). */
export const MAX_WORDS = 4000;

export const BAR_WORDS = {
  /** The box across the top of every page (the owner's answer 7 b, 3 November 2026). */
  box: "Ask Rahat about your classes, your children or the school",
  /** The same box on the parent side: a parent has children at the school, not classes. */
  parentBox: "Ask Rahat about your children or the school",
  /** The field's name for a screen reader, and the bar's. */
  label: "Ask Rahat",
  close: "Close",
  send: "Ask",
  /** Shown when Rahat has said nothing yet after a second. */
  working: "Rahat is looking…",
  /** Under a question Rahat answered by opening a page. */
  opening: (title: string) => `Opening ${title}…`,
  /**
   * A request for the attendance register that names no Section, when it
   * opens for more than one of the person's Sections: a button to each
   * follows (lib/agent/pages.ts, #1583).
   */
  whichSection: "Which Section?",
  /**
   * The same, when more registers open than an answer has buttons for: the
   * person asks again with the Section, since Rahat reads no reply to its
   * question as a Section (the coordinator, 23 December 2026).
   */
  askAgain: (example: string) => `Which Section? Ask again with its name, such as "Open ${example}'s register".`,
  /**
   * The bar's button that moves the chat into the panel beside the page (pull
   * request 6), named for what it does, since "Continue" alone left a teacher
   * unsure whether it would send something (#623).
   */
  continue: "Open panel",
  /** The same button on the Your chats page, which opens the chat on the page itself rather than in the panel. */
  continueHere: "Continue here",
  /** The panel's name, its heading and its field for the next question. */
  panel: "Rahat",
  reply: "Reply",
  /** Under an answer that broke off because the page was left before it came. */
  stoppedEarly: "This answer stopped when the page was left.",
  refused: {
    empty: "Type a question first.",
    too_long: "That's more than Rahat can read at once. Ask in fewer words.",
    no_chat: "That chat has ended. Ask again and Rahat starts a new one.",
    duplicate: "Rahat is already answering that.",
  },
  signIn: "Sign in again to ask Rahat.",
  notYours: "Rahat can't answer here. Open your school's own pages and ask there.",
  /** A parent asking about a school where they have no confirmed child. */
  notYourSchool: "Rahat answers only about your own children's school.",
  tooMany: "That's a lot of questions at once. Wait a moment and ask again.",
  unreachable: "Couldn't reach Rahat. Check the connection and try again.",
  /**
   * The document or layout open on the page could not save what was typed
   * just before the question, so the bar did not ask: Rahat's change to the
   * older words would have replaced it (lib/documents/rahat-writes.ts).
   */
  pageNotSaved: "Your page hasn't saved what you typed yet, so Rahat hasn't asked. Try again once it says Saved.",
} as const;

/** The Your chats page and its side-menu row (pull request 7; the owner's answer 8, 4 November 2026). */
export const CHATS_WORDS = {
  title: "Your chats",
  intro: "Your chats with Rahat from the last 30 days. Only you can read them.",
  newChat: "New chat",
  search: "Search chats",
  searchButton: "Search",
  clearSearch: "All chats",
  listLabel: "Your chats with Rahat",
  loading: "Reading your chats…",
  none: "No chats yet. Ask Rahat anything from the box at the top of any page.",
  noneFound: (words: string) => `No chats have "${words}" in them.`,
  newChatHint: "Ask Rahat anything below. The chat is kept here for 30 days.",
  gone: "This chat has gone. Chats are kept for 30 days after their last message.",
  /** The cards waiting for the person, above a new chat (pull request 8b). */
  waiting: "Waiting for you",
  fromChat: "From your chat:",
  /** The panel's link to this page, at its foot. */
  open: "Your chats",
} as const;

/** The key that opens the bar: ⌘K on a Mac, Ctrl+K elsewhere (the owner's answer 7 b). */
export function opensBar(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, mac: boolean): boolean {
  if (e.key.toLowerCase() !== "k" || e.altKey || e.shiftKey) return false;
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

/** How the box names the key: "⌘K" on a Mac, "Ctrl K" elsewhere. */
export const keyName = (mac: boolean) => (mac ? "⌘K" : "Ctrl K");

/**
 * Speaking to the bar (the voice plan's V4; docs/voice.md, "Speak in the
 * bar"): a microphone beside the box and in the bar, and a hold of the bar's
 * key. Rahat never answers aloud (the owner's answer 2a): the words appear in
 * the field to check, and nothing is asked until the person sends them.
 */
export const BAR_VOICE_WORDS = {
  /** The microphone button's name, beside the box and in the bar. */
  speak: "Speak",
  listening: "Listening. Your words appear here to check before you send them.",
  holding: (key: string) => `Listening while you hold ${key}. Let go, then check your words.`,
  writing: "Writing down what you said…",
  /** A hold ended while the browser was still opening the microphone: the first time, it asks first. */
  allowThenHold: (key: string) => `Allow the microphone if your browser asks, then hold ${key} again.`,
} as const;

/** How long the bar's key is held before Rahat listens: a quick press opens the bar to type, as it always has. */
export const HOLD_TO_SPEAK_MS = 400;

/**
 * A Mac sends no K let go while ⌘ is down, but a held K repeats: there a hold
 * counts only once K repeats, and ends when ⌘ is let go or K stops repeating
 * for this long (slow repeat settings repeat about every two seconds at most).
 */
export const MAC_REPEAT_GAP_MS = 2_000;

/** Whether letting go of this key ends a hold of the bar's key: the K, or ⌘ on a Mac and Ctrl elsewhere (a Mac sends no K let go while ⌘ is down). */
export function endsHold(e: { key: string }, mac: boolean): boolean {
  return e.key.toLowerCase() === "k" || e.key === (mac ? "Meta" : "Control");
}

/**
 * A field's words with spoken words added after them, a space between, no
 * longer than the field takes. `replace` when the field's words are all
 * selected (the question just sent): spoken words take their place, as typing
 * would.
 */
export function addSpoken(text: string, words: string, max: number = MAX_WORDS, replace = false): string {
  const said = words.replace(/\s+/g, " ").trim();
  if (said === "") return text;
  const before = replace ? "" : text.replace(/\s+$/, "");
  return (before === "" ? said : `${before} ${said}`).slice(0, max);
}
