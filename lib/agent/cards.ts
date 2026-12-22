/**
 * Rahat's cards as a person sees them (docs/rahat-bar.md, decisions 2, 12 and
 * 13; the Rahat bar plan, answer 8): what Rahat proposes to change, waiting
 * for Approve, Edit or Decline, and what became of it. One card is one row
 * of `rahat_cards` (migration 20261104120000), so the chat, "Waiting for
 * you" and the bell show the same card and deciding it once clears it
 * everywhere. A card waits 7 days and then expires; an approved card's
 * change can be undone for 30 minutes.
 *
 * Shared by the browser and the server, so it imports nothing that runs
 * only on the server.
 */

/** What became of a card, as the person reads it. */
export type CardState =
  /** Waiting for Approve, Edit or Decline. */
  | "waiting"
  /** Approved, and Rahat has not yet recorded what came of it. */
  | "approved"
  /** Approved and carried out. */
  | "done"
  /** Approved, and it could not be carried out; nothing was changed. */
  | "failed"
  | "declined"
  /** Nobody answered it in 7 days (decision 12). */
  | "expired"
  /** Cancelled after the person's last day at the school. */
  | "cancelled";

/** The change a card carried out: its line in "What Rahat did for you", and its Undo. */
export type ShownChange = {
  stepId: string;
  summary: string;
  doneAt: string;
  /** What an Undo did, once one was pressed. */
  undo: "undone" | "changed_since" | null;
};

export type ShownCard = {
  id: string;
  /** The question it was proposed in, so a chat read back shows it under Rahat's answer. */
  runId: string | null;
  tool: string;
  title: string;
  /** What Rahat proposed, and the version the person approved (their edit, or the proposal). */
  proposal: Record<string, unknown>;
  final: Record<string, unknown> | null;
  edited: boolean;
  cannotUndo: boolean;
  state: CardState;
  /** Why it could not be carried out, as a short code. */
  failed: string | null;
  expiresAt: string;
  change: ShownChange | null;
  /**
   * When Rahat's clock started the run that proposed it, for a card prepared
   * while the person was away (the Rahat bar, step 18a); absent otherwise.
   * Read with the chat (chat-read.ts, withChanges).
   */
  awayAt?: string | null;
};

/** A card's row, as the person's own read of `rahat_cards` returns it. */
export type CardRow = {
  id: string;
  run_id: string | null;
  tool: string;
  title: string;
  proposal: unknown;
  final: unknown;
  edited: boolean;
  cannot_undo: boolean;
  status: string;
  outcome: string | null;
  outcome_reason: string | null;
  expires_at: string;
};

/** The columns of `rahat_cards` a CardRow reads. */
export const CARD_COLUMNS = "id, run_id, tool, title, proposal, final, edited, cannot_undo, status, outcome, outcome_reason, expires_at";

/** The change step of an approved card, as the person's own read of `rahat_steps` returns it. */
export type ChangeRow = { id: string; card_id: string | null; summary: string | null; done_at: string; undo_outcome: string | null };

export const CHANGE_COLUMNS = "id, card_id, summary, done_at, undo_outcome";

/** How long an approved change can be undone (docs/rahat-bar.md, decision 2). */
export const UNDO_MINUTES = 30;

const asObject = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** A card's state from its row: a waiting card past its 7 days is expired, even before the clock's next pass marks it. */
export function cardState(row: Pick<CardRow, "status" | "outcome" | "expires_at">, now: Date): CardState {
  if (row.status === "waiting") return Date.parse(row.expires_at) <= now.getTime() ? "expired" : "waiting";
  if (row.status === "approved") return row.outcome === "done" ? "done" : row.outcome === "failed" ? "failed" : "approved";
  if (row.status === "declined" || row.status === "expired" || row.status === "cancelled") return row.status;
  return "cancelled";
}

export function shownCard(row: CardRow, change: ChangeRow | null, now: Date): ShownCard {
  return {
    id: row.id,
    runId: row.run_id,
    tool: row.tool,
    title: row.title,
    proposal: asObject(row.proposal) ?? {},
    final: asObject(row.final),
    edited: row.edited,
    cannotUndo: row.cannot_undo,
    state: cardState(row, now),
    failed: row.outcome === "failed" ? row.outcome_reason : null,
    expiresAt: row.expires_at,
    change:
      change && change.summary
        ? {
            stepId: change.id,
            summary: change.summary,
            doneAt: change.done_at,
            undo: change.undo_outcome === "undone" || change.undo_outcome === "changed_since" ? change.undo_outcome : null,
          }
        : null,
  };
}

/** When a change's Undo closes. */
export function undoUntil(doneAt: string): Date {
  return new Date(Date.parse(doneAt) + UNDO_MINUTES * 60_000);
}

/** Whether a card's change can still be undone: carried out, not undone, inside its 30 minutes, and not one that cannot be. */
export function undoOpen(card: Pick<ShownCard, "state" | "cannotUndo" | "change">, now: Date): boolean {
  return card.state === "done" && !card.cannotUndo && card.change !== null && card.change.undo === null && now < undoUntil(card.change.doneAt);
}

/** How far a card has come: waiting, then decided, then its change undone (or found changed since). */
function stage(card: Pick<ShownCard, "state" | "change">): number {
  if (card.state === "waiting") return 0;
  return card.change?.undo ? 2 : 1;
}

/**
 * The card to draw: the one this tab last saw it become, when that is
 * further along than the one it was handed (#569). "Continue" hands the
 * panel the chat as its answers arrived, with each card as it was proposed,
 * so a card the person had already decided in the bar would otherwise ask
 * again. A card only ever moves forward, so the one further along is true.
 */
export function furtherAlong<T extends Pick<ShownCard, "id" | "state" | "change">>(seen: T | undefined, given: T): T {
  return seen !== undefined && seen.id === given.id && stage(seen) > stage(given) ? seen : given;
}

/**
 * A change Rahat carried out for the person, as "What Rahat did for you"
 * lists it (pull request 8c): its line, when, what an Undo did, and the chat
 * it was asked in (null once that chat has gone).
 */
export type DoneChange = {
  stepId: string;
  /** The change's kind (`rahat_steps.tool`), for the words of its own it says once undone. */
  tool: string;
  summary: string;
  doneAt: string;
  undo: "undone" | "changed_since" | null;
  cannotUndo: boolean;
  chat: { id: string; title: string } | null;
};

/** Whether a change can still be undone: not one that cannot be, not undone yet, and inside its 30 minutes. */
export function changeUndoOpen(change: Pick<DoneChange, "cannotUndo" | "undo" | "doneAt">, now: Date): boolean {
  return !change.cannotUndo && change.undo === null && now < undoUntil(change.doneAt);
}

const INDIA_DAY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" });

/** The day in India, YYYY-MM-DD, a moment fell on. */
function dayInIndia(at: Date): string {
  const parts = Object.fromEntries(INDIA_DAY.formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** The day before a YYYY-MM-DD. */
function dayBefore(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) - 1)).toISOString().slice(0, 10);
}

const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

/** When a change was made, in India: "Today at 4:35 pm", "Yesterday at 9:10 am", "2 November at 4:35 pm". */
export function doneWhen(doneAt: string, now: Date): string {
  const at = new Date(doneAt);
  const day = dayInIndia(at);
  const today = dayInIndia(now);
  const words = day === today ? "Today" : day === dayBefore(today) ? "Yesterday" : SHORT_DAY.format(at);
  return `${words} at ${timeInIndia(at)}`;
}

/** The same moment inside a sentence: "today at 4:35 pm", "yesterday at 9:10 am", "2 November at 4:35 pm". */
export function whenInSentence(at: string, now: Date): string {
  const words = doneWhen(at, now);
  return words.startsWith("Today") || words.startsWith("Yesterday") ? words[0]!.toLowerCase() + words.slice(1) : words;
}

/** The line on a card, or a home item, from a run Rahat's clock made while the person was away (step 18a). */
export function preparedAway(at: string, now: Date): string {
  return `Prepared while you were away, ${whenInSentence(at, now)}`;
}

/** How many changes Rahat made for the person today and yesterday, in India, that still stand: the home page's opening line. */
export function thingsSinceYesterday(changes: readonly Pick<DoneChange, "doneAt" | "undo">[], now: Date): number {
  const yesterday = dayBefore(dayInIndia(now));
  return changes.filter((c) => c.undo !== "undone" && dayInIndia(new Date(c.doneAt)) >= yesterday).length;
}

/** The words of "What Rahat did for you" (docs/rahat-bar.md, decisions 13 and 17). */
export const DONE_WORDS = {
  // button-words-allow: the name Harsh chose for this list (docs/rahat-bar.md, decision 13), kept whole
  title: "What Rahat did for you",
  intro: "Every change Rahat made for you in the last 30 days, the newest first. Most can be undone for 30 minutes after they were made.",
  none: "Rahat hasn't changed anything for you yet. When you approve one of its cards, what it did is listed here.",
  loading: "Reading what Rahat did…",
  /** The home page's opening line. */
  opener: (n: number) => `Rahat's changes (${n})`,
} as const;

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-11-06" as "Friday, 6 November 2026" (Rahat writes dates day first, in words). */
export function dayInWords(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  if (Number.isNaN(date.getTime())) return iso;
  const parts = Object.fromEntries(DAY.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`;
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** A moment as the time of day in India: "4:35 pm". */
export function timeInIndia(at: Date): string {
  const parts = Object.fromEntries(TIME.formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.hour}:${parts.minute} ${(parts.dayPeriod ?? "").toLowerCase()}`.trim();
}

/** What Rahat hands the model after it proposes a change: the card, and that nothing has changed. */
export const CARD_WAITING =
  "A card is now in front of the person, with Approve, Edit and Decline. Nothing has changed yet, and the card itself tells them that nothing will until they press Approve. Say in one short sentence what you proposed, say nothing about approving or saving, and never say it is done.";

/** What the model reads once a card the person's own words decided was carried out at once (CardProposal.setAtOnce). */
export const CARD_SET_AT_ONCE =
  "It is done: the card in front of the person shows it done, with Undo for 30 minutes. Say in one short sentence what was done and when, and never ask them to approve it.";

/** What the model reads when such a card could not be carried out, when the change gave no words of its own. */
export const CARD_NOT_SET = "It could not be done, and nothing was changed. Say so in one short sentence and offer to try again.";

/** The words of a card (decision 13: "cannot be undone" is said on the card before the tap). */
export const CARD_WORDS = {
  approve: "Approve",
  edit: "Edit",
  decline: "Decline",
  back: "Back",
  waiting: "Nothing changes until you press Approve.",
  /** The same, for a card whose Approve says what it does ("Send to 5 families now"). */
  waitingOn: (label: string) => `Nothing changes until you press "${label}".`,
  cannotUndo: "Once it is done, this cannot be undone.",
  working: "Rahat is doing this…",
  approved: "Approved.",
  done: "Done.",
  undo: "Undo",
  undoUntil: (at: Date) => `You can undo this until ${timeInIndia(at)}.`,
  undoing: "Undoing…",
  undone: "Undone. It is back as it was before Rahat changed it.",
  changedSince: "Rahat left this as it is, because it was changed after Rahat did it.",
  declined: "Declined. Nothing was changed.",
  expired: "Nobody answered this card in 7 days, so it expired. Nothing was changed. Ask Rahat again if you still need it.",
  cancelled: "This card was cancelled. Nothing was changed.",
  failed: "Rahat couldn't do this, so nothing was changed.",
  edited: "Approved with your changes.",
  refused: {
    decided: "This card was already decided.",
    expired: "This card has expired. Ask Rahat again if you still need it.",
    gone: "This card has gone. Ask Rahat again if you still need it.",
    unknown: "Rahat can't carry out this card any more. Ask Rahat again.",
    notValid: "Check what you changed, then press Approve again.",
    undoClosed: "Undo was open for 30 minutes, and that time has passed.",
    undoDone: "This was already undone.",
    /** The page open on the document could not save what was typed first, so the card did not go ahead (lib/documents/rahat-writes.ts). */
    pageNotSaved: "Your page hasn't saved what you typed yet, so nothing was changed. Try again once it says Saved.",
  },
} as const;
