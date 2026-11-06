/**
 * The words the Rahat bar shows, and the one rule it shares with the socket
 * (the longest question), with nothing that runs only on the server, so the
 * box in the browser and the socket on the server read the same lines (docs/rahat-bar.md,
 * section 2; the Rahat bar plan, answers 7
 * and S). Rahat is never called an agent, an assistant or a bot on screen
 * (the owner, 17 October 2026).
 */

/**
 * When neither Claude nor the backup answers (both vendors down at once, or a
 * fault in Rahat). The owner's words of 5 November 2026, in place of "Rahat
 * can't answer right now. Everything else works.", which the owner found would
 * breed fear and distrust: say it with optimism.
 */
export const CANT_ANSWER = "Rahat is taking longer than usual. Please ask again in a minute.";
/**
 * Shown in place of Rahat's words so far when Claude broke off partway
 * through an answer and the backup carries on with the same question (the
 * owner's words of 5 November 2026; socket.ts). The backup's answer replaces
 * it as soon as its words come.
 */
export const ROADBLOCK = "We hit a roadblock, but we're going to still help you.";
export const STOPPED = "This took longer than it should, so Rahat stopped. Try asking in smaller steps.";

/** The longest question a person can type (`rahat_messages`, a person's body). */
export const MAX_WORDS = 4000;

/**
 * Which line the bar shows while Rahat reads, in place of "Rahat is
 * looking…" (the owner, 6 November 2026: make the wait feel shorter by
 * showing what Rahat is doing, and try two ways side by side before
 * picking): "rahat", Rahat's own line for each lookup, filled in from what it
 * asked for ("Reading 4-A's register for today…"; doing.ts), or "claude",
 * Claude's own progress notes between lookups. The socket streams both, so
 * the race's harness can set them side by side (thinking-line.ts); Rahat's
 * own lines show until the owner picks.
 */
export const THINKING_LINE_FROM: "rahat" | "claude" = "rahat";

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
   * The bar's button that moves the chat into the panel beside the page (pull
   * request 6), named for what it does, since "Continue" alone left a teacher
   * unsure whether it would send something (#623).
   */
  continue: "Continue in the side panel",
  /** The same button on the Your chats page, which opens the chat on the page itself rather than in the panel. */
  continueHere: "Continue on this page",
  /** The panel's name, its heading and its field for the next question. */
  panel: "Rahat",
  reply: "Reply to Rahat",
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
} as const;

/** The Your chats page and its side-menu row (pull request 7; the owner's answer 8, 4 November 2026). */
export const CHATS_WORDS = {
  title: "Your chats",
  intro: "Your chats with Rahat from the last 30 days. Only you can read them.",
  newChat: "New chat",
  search: "Search your chats",
  searchButton: "Search",
  clearSearch: "Show all chats",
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
