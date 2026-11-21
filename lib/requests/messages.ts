/**
 * The Messages pages for staff (capability 3, R4; docs/communication.md,
 * the owner's answers 20 and 21 of 9 November 2026): the words they say and
 * the rules they draw by, kept pure so a test reads them without a database
 * or a browser.
 *
 * THE LIST holds every conversation the person sent or received, open ones
 * first, then the newest (lib/requests/read.ts orders them). A clerk of the
 * office also reads the office's shared requests there, and two more views of
 * them: "Not taken", the open ones nobody has taken yet, and "Mine", the ones
 * they took. The first clerk to open or answer one takes it; a second is
 * told who has it and may still write (warned, never locked).
 *
 * A CONVERSATION shows what each side may press while it is open: either side
 * writes again and marks it done; the asker takes it back; the recipient
 * declines with a reason, and takes on something to do with "I'll do it".
 * "Not now" belongs to the card in Rahat's inbox (R11), not to this page.
 * Once closed, a line says how: who marked it done, declined it or took it
 * back. Rahat's own lines (it moved, the seven quiet days, the register
 * taken) are messages of their own.
 *
 * Pure: no Supabase, no React.
 */

import { DECLINE_WORDS, type RequestKind } from "./compose";
import { requestNews } from "./news";
import type { RequestMessage, RequestState, RequestSummary } from "./read";

/** The office's views of its shared requests, as the list's address names them (?view=). */
export const OFFICE_VIEWS = ["all", "not-taken", "mine"] as const;
export type OfficeView = (typeof OFFICE_VIEWS)[number];

/** The view an address asks for; anything else is the whole list. */
export function officeView(value: unknown): OfficeView {
  return typeof value === "string" && (OFFICE_VIEWS as readonly string[]).includes(value) ? (value as OfficeView) : "all";
}

export const MESSAGES_WORDS = {
  title: "Messages",
  intro: "Every conversation you sent or received, open ones first. Each one stays here.",
  newMessage: "New message",
  none: "No conversations yet. Press New message to write to a colleague, the office or a child's parents.",
  views: { all: "All", "not-taken": "Not taken", mine: "Mine" } satisfies Record<OfficeView, string>,
  viewsLabel: "Which conversations",
  noneNotTaken: "Every request to the office has been taken.",
  noneMine: "You haven't taken any of the office's requests.",
  kinds: { question: "A question", task: "Something to do" } satisfies Record<RequestKind, string>,
  /** A family's absence note, in place of "A question": it tells, and closes as it is sent (#765). */
  absenceNote: "A note from a parent",
  states: { open: "Open", done: "Done", declined: "Declined", expired: "Closed", withdrawn: "Taken back" } satisfies Record<RequestState, string>,
  yourTurn: "Your turn",
  toOffice: "To the office",
  to: (name: string, label: string | null) => (label ? `To ${name}, ${label}` : `To ${name}`),
  from: (name: string) => `From ${name}`,
  fromToOffice: (name: string) => `From ${name}, to the office`,
  about: (child: string) => `About ${child}`,
  neededBy: (day: string) => `Needed by ${day}`,
  notTaken: "Not taken yet",
  takenByYou: "Taken by you",
  takenBy: (name: string) => `Taken by ${name}`,
  aColleague: "a colleague",
  conversation: {
    back: "Messages",
    sent: (to: string) => `Sent to ${to}.`,
    closes: (day: string) => `If nobody writes, Rahat closes it on ${day}.`,
    you: "You",
    rahat: "Rahat",
    choice: (code: string) => `Pressed: ${code.replace(/_/g, " ")}`,
    /** The reply box's label once this side has written on the conversation. */
    reply: "Write again",
    /** Its label for this side's first answer (#765). */
    firstReply: "Reply",
    replyHint: "They see it in Messages and in their Waiting for you.",
    send: "Send",
    sending: "Sending…",
    accept: "I'll do it",
    acceptHint: "Say you'll do it. It stays in your Waiting for you until you press Done.",
    accepted: (who: string) => (who === "You" ? "You said you'll do it." : `${who} said they'll do it.`),
    done: "Done",
    doneAsk: "Mark this done? The conversation closes, and nobody can write on it again.",
    doneConfirm: "Mark it done",
    withdraw: "Take it back",
    withdrawAsk: "Take this back? It closes, and they no longer need to answer. Your words stay.",
    withdrawConfirm: "Take it back",
    decline: "Decline",
    declineLegend: "Why are you declining?",
    declineWords: "Say why",
    declineWordsHint: "They see it with the reason. Up to 500 characters.",
    declineWordsOptional: "Optional",
    declineConfirm: "Decline",
    goBack: "Go back",
    working: "One moment…",
    tookIt: "You've taken this for the office.",
    takenByOther: (name: string) => `${name} has taken this for the office. You can still write here, so check with them first.`,
    closedDone: (who: string) => (who === "You" ? "You marked this done." : `${who} marked this done.`),
    closedDeclined: (who: string) => (who === "You" ? "You declined it" : `${who} declined it`),
    closedWithdrawn: (who: string) => (who === "You" ? "You took this back." : `${who} took this back.`),
    closedOn: (when: string) => `Closed ${when}.`,
  },
  compose: {
    title: "New message",
    intro: "Write to a colleague, the office or a child's parents. They see it in Messages and in their Waiting for you.",
    back: "Messages",
    aboutLegend: "About a child",
    aboutHint: "Optional. Choose a child to write to their parents or their teachers.",
    findLabel: "Find the child",
    findHint: "Type at least two letters of the name or the admission number.",
    findNone: "No child within your reach matches that.",
    findMore: "More children match. Type more of the name.",
    chosen: (name: string) => `About ${name}`,
    change: "Change",
    notAbout: "Not about a child",
    toLegend: "To",
    toFilter: "Find a colleague",
    toFilterHint: "Type a name to find anyone at the school.",
    toNone: "Nobody matches that name.",
    toEmpty: "There's nobody you can write to here yet.",
    toMore: (n: number) => `${n} more. Type a name to find them.`,
    // The office is the Office department's people today (20261121180000),
    // and screens say who is handling an item, never who took it.
    officeHint: "Everyone in the Office. Whoever opens it first is handling it.",
    familyHint: "Every parent of the child on Rahat can read it and answer.",
    kindLegend: "What is it?",
    kindHints: { question: "They answer in words.", task: "They press I'll do it, then Done." } satisfies Record<RequestKind, string>,
    titleLabel: "Title",
    titleHint: "A few words they'll see in their list.",
    bodyLabel: "Message",
    neededByLabel: "Needed by",
    optional: "Optional",
    send: "Send",
    sending: "Sending…",
    cancel: "Cancel",
  },
} as const;

/** One of the office's shared requests, read by a clerk of the office. */
export function isOfficeRequest(r: RequestSummary): boolean {
  return r.side === "recipient" && r.recipient?.kind === "office";
}

/** The conversations an office view shows; the whole list for "all". */
export function inView(list: readonly RequestSummary[], view: OfficeView, staffId: string): RequestSummary[] {
  if (view === "not-taken") return list.filter((r) => isOfficeRequest(r) && r.state === "open" && r.recipient!.claimedBy === null);
  if (view === "mine") return list.filter((r) => isOfficeRequest(r) && r.recipient!.claimedBy === staffId);
  return [...list];
}

/** How many open office requests nobody has taken, for the "Not taken" view's count. */
export function notTakenCount(list: readonly RequestSummary[]): number {
  return list.filter((r) => isOfficeRequest(r) && r.state === "open" && r.recipient!.claimedBy === null).length;
}

/** With whom, as a row says it: "To Ritu Sharma, Class teacher of 8-B", "From Meera Iyer, to the office". */
export function withWhom(r: RequestSummary): string {
  if (r.side === "asker") {
    if (!r.recipient || r.recipient.kind === "office") return MESSAGES_WORDS.toOffice;
    return MESSAGES_WORDS.to(r.recipient.name, r.recipient.label);
  }
  return isOfficeRequest(r) ? MESSAGES_WORDS.fromToOffice(r.askerName) : MESSAGES_WORDS.from(r.askerName);
}

/** Who has an office request, for a clerk: not taken yet, taken by them, or by whom. Null for anything else. */
export function officeLine(r: RequestSummary, staffId: string, names: ReadonlyMap<string, string>): string | null {
  if (!isOfficeRequest(r)) return null;
  const by = r.recipient!.claimedBy;
  if (by === null) return r.state === "open" ? MESSAGES_WORDS.notTaken : null;
  if (by === staffId) return MESSAGES_WORDS.takenByYou;
  return MESSAGES_WORDS.takenBy(names.get(by) ?? MESSAGES_WORDS.aColleague);
}

/** Whether the conversation waits on the person: the same rule as "Waiting for you" (lib/requests/news.ts). */
export function isYourTurn(r: RequestSummary, staffId: string, today: string): boolean {
  return requestNews([r], { today, staffId, href: () => "" }).waiting.length > 0;
}

/** What the person may press on a conversation, by their side, while it is open. */
export type ConversationActions = { reply: boolean; accept: boolean; done: boolean; decline: boolean; withdraw: boolean };

export function actionsFor(r: RequestSummary): ConversationActions {
  if (r.state !== "open") return { reply: false, accept: false, done: false, decline: false, withdraw: false };
  if (r.side === "asker") return { reply: true, accept: false, done: true, decline: false, withdraw: true };
  return { reply: true, accept: r.kind === "task" && !r.recipient?.accepted, done: true, decline: true, withdraw: false };
}

/** Who wrote a message, as the conversation names them: "You", "Rahat", or their name. */
export function authorOf(m: RequestMessage, userId: string, r: RequestSummary): string {
  const words = MESSAGES_WORDS.conversation;
  if (m.side === "rahat") return words.rahat;
  if (m.authorUserId !== null && m.authorUserId === userId) return words.you;
  return m.authorName ?? (m.side === "asker" ? r.askerName : (r.recipient?.name ?? MESSAGES_WORDS.aColleague));
}

/** The other side's name, as the closing lines say it, from where the person stands. */
function otherSide(r: RequestSummary): string {
  if (r.side === "asker") return r.recipient?.kind === "office" ? "The office" : (r.recipient?.name ?? "The office");
  return r.askerName;
}

/**
 * How a closed conversation ended, from where the person stands: "Ritu Sharma
 * declined it: Not mine to answer.", "You marked this done." Null while it is
 * open, and when Rahat closed it, since Rahat's own line says so.
 */
export function closingLine(r: RequestSummary): string | null {
  const words = MESSAGES_WORDS.conversation;
  const by = (side: "asker" | "recipient" | "rahat" | null) => (side === r.side ? words.you : otherSide(r));
  if (r.state === "done") return r.closedSide === "rahat" || r.closedSide === null ? null : words.closedDone(by(r.closedSide));
  if (r.state === "withdrawn") return words.closedWithdrawn(by("asker"));
  if (r.state === "declined") {
    const reason = r.declineReason ? DECLINE_WORDS[r.declineReason] : null;
    const why = r.declineReason === "other" ? r.declineWords : [reason, r.declineWords].filter(Boolean).join(": ");
    return `${words.closedDeclined(by("recipient"))}${why ? `: ${why}` : ""}.`;
  }
  return null;
}

/** Whether the "I'll do it" line shows, and in whose words: the recipient took on something to do. */
export function acceptedLine(r: RequestSummary): string | null {
  if (r.kind !== "task" || !r.recipient?.accepted) return null;
  return MESSAGES_WORDS.conversation.accepted(r.side === "recipient" ? MESSAGES_WORDS.conversation.you : (r.recipient.name ?? MESSAGES_WORDS.aColleague));
}

/** One person the New message picker offers, as lib/requests/read.ts reads them. */
export type PickerPerson = { kind: "staff" | "office" | "family"; staffId: string | null; studentId: string | null; name: string; label: string | null; sortOrder: number };

/** A person's value in the picker: "office", "family:<child>", "staff:<id>". */
export function personValue(p: Pick<PickerPerson, "kind" | "staffId" | "studentId">): string {
  if (p.kind === "staff") return `staff:${p.staffId}`;
  if (p.kind === "family") return `family:${p.studentId}`;
  return "office";
}

/** How many people the picker shows before a name is typed: the child's own people and the office, then a few colleagues. */
export const PICKER_FIRST = 8;

/**
 * The people the picker shows for what was typed. With nothing typed: the
 * child's parents and teachers and the office (everyone before the plain
 * colleagues), then colleagues up to PICKER_FIRST. With a name typed: every
 * person whose name or role matches each word. The address book's order is
 * kept.
 */
export function pickerMatches<T extends PickerPerson>(people: readonly T[], typed: string): { shown: T[]; more: number } {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    const first = people.filter((p) => p.sortOrder < 4);
    const shown = [...first, ...people.filter((p) => p.sortOrder >= 4).slice(0, Math.max(0, PICKER_FIRST - first.length))];
    return { shown, more: people.length - shown.length };
  }
  const shown = people.filter((p) => {
    const hay = `${p.name} ${p.label ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  return { shown, more: 0 };
}
