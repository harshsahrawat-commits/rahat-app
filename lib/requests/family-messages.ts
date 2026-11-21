/**
 * The Messages pages for parents (capability 3, R5; docs/communication.md,
 * the owner's answers 20 and 21 of 9 November 2026, and the plan's default
 * "parents reply with buttons first, Other for words"): the words they say and
 * the rules they draw by, kept pure so a test reads them without a database
 * or a browser. The staff pages' rules (lib/requests/messages.ts) are reused
 * where they hold for a family too; what differs is here.
 *
 * A FAMILY IS ONE SIDE. Any confirmed parent of the child reads, writes and
 * answers the family's conversations, so "You" on a message is this parent,
 * and the other parent's messages carry their name.
 *
 * BUTTONS FIRST. When the school asked the family a question and it is the
 * family's turn, the parent answers with one tap ("Yes", "No", "Thank you"),
 * each written as their own words beside the button's code; "Write a reply"
 * is the "Other". When the family asked and the school replied, "Thank you,
 * that's all" thanks them and closes it in one press. Something to do takes
 * "I'll do it", then Done, or "Can't do it" with a reason. No model runs at
 * the parent's end for any of it.
 *
 * WRITING. A parent writes only questions, about one of their children, to
 * the people the address book offers for that child (request_people()); the
 * first line of the message becomes its title in the other person's list, so
 * a parent writes one box, as on WhatsApp.
 *
 * Pure: no Supabase, no React.
 */

import { DECLINE_WORDS, REQUEST_LIMITS, type DeclineReason } from "./compose";
import { actionsFor, MESSAGES_WORDS, personValue, type ConversationActions } from "./messages";
import { requestNews } from "./news";
import type { RequestMessage, RequestPerson, RequestSummary } from "./read";

/** Where the family's Messages pages live. */
export const FAMILY_MESSAGES_PATH = "/parent/messages";
export const FAMILY_NEW_MESSAGE_PATH = "/parent/messages/new";

/** A message as the parent's conversation route gives it: with whether this parent wrote it. */
export type FamilyMessage = RequestMessage & { mine: boolean };

/** One tap that answers: its code (kept beside the words), its label and the words it writes. */
export type QuickReply = { code: string; label: string; body: string; closes: boolean };

/** The reasons a family may give for "Can't do it": the staff side's office and "not mine" reasons are not theirs. */
export const FAMILY_DECLINE_REASONS = ["cant_today", "later_this_week", "other"] as const satisfies readonly DeclineReason[];

/** The longest title a parent's first line becomes, before it is cut at a word with "…". */
export const FAMILY_TITLE_MAX = 80;

export const FAMILY_MESSAGES_WORDS = {
  menu: "Messages",
  title: "Messages",
  intro: "Every conversation with your children's school, open ones first. Each one stays here.",
  newMessage: "New message",
  none: "No conversations yet. Press New message to write to your child's teachers or the school's office.",
  yourTurn: "Your turn",
  about: (child: string) => `About ${child}`,
  ask: {
    person: (name: string) => `Ask ${name}`,
    office: "Ask the office",
    label: (child: string) => `Write to ${child}'s school`,
  },
  conversation: {
    back: "Messages",
    sent: (to: string) => `Sent to ${to}.`,
    closes: (day: string) => `If nobody writes, Rahat closes it on ${day}.`,
    quickLegend: "Answer with one tap",
    writeReply: "Write a reply",
    writeAgain: "Write again",
    replyLabel: "Your reply",
    replyHint: "The school sees it in their Messages.",
    send: "Send",
    sending: "Sending…",
    accept: "I'll do it",
    acceptHint: "Tell the school you'll do it. It stays in your Waiting for you until you press Done.",
    done: "Done",
    doneAsk: "Mark this done? The conversation closes, and nobody can write on it again.",
    doneConfirm: "Mark it done",
    withdraw: "Take it back",
    withdrawAsk: "Take this back? It closes, and the school no longer needs to answer. Your words stay.",
    withdrawConfirm: "Take it back",
    decline: "Can't do it",
    declineLegend: "Why not?",
    declineWords: "Say why",
    declineWordsHint: "The school sees it with the reason. Up to 500 characters.",
    declineWordsOptional: "Optional",
    declineConfirm: "Send",
    goBack: "Go back",
    working: "One moment…",
  },
  compose: {
    title: "New message",
    intro: "Write to your child's teachers or the school's office. They see it in their Messages and answer you here.",
    back: "Messages",
    childLegend: "About which child",
    toLegend: "To",
    toFilter: "Find someone at the school",
    toFilterHint: "Type a name or a subject.",
    toNone: "Nobody matches that.",
    toEmpty: "There's nobody to write to at this child's school on Rahat yet. Ask the office when you next visit.",
    toMore: (n: number) => `${n} more. Type a name to find them.`,
    toFailed: "Couldn't load who you can write to. Try again in a moment.",
    officeHint: "The school's office. Whoever opens it first answers you.",
    bodyLabel: "Your message",
    bodyHint: "Its first line becomes its title in their list.",
    send: "Send",
    sending: "Sending…",
    cancel: "Cancel",
    chooseChild: "Choose which child it's about.",
  },
} as const;

/** The child a conversation is about, or the child whose family wrote or was written to. */
export function requestChild(r: RequestSummary): string | null {
  return r.aboutStudentId ?? r.askerStudentId ?? r.recipient?.studentId ?? null;
}

/** With whom, from the family's side: "To Ritu Sharma, Class teacher of 3-A", "To the office", "From Ritu Sharma". */
export function familyWithWhom(r: RequestSummary): string {
  if (r.side === "asker") {
    if (!r.recipient || r.recipient.kind === "office") return MESSAGES_WORDS.toOffice;
    return MESSAGES_WORDS.to(r.recipient.name, r.recipient.label);
  }
  return MESSAGES_WORDS.from(r.askerName);
}

/** Whom it went to, as "Sent to …" says it: "Ritu Sharma, Class teacher of 3-A", "the office". */
export function sentTo(r: RequestSummary): string {
  if (!r.recipient || r.recipient.kind === "office") return "the office";
  return r.recipient.label ? `${r.recipient.name}, ${r.recipient.label}` : r.recipient.name;
}

/** Whether the conversation waits on the family: the same rule as their "Waiting for you" (lib/requests/news.ts). */
export function isFamilyTurn(r: RequestSummary, today: string): boolean {
  return requestNews([r], { today, staffId: null, href: () => "" }).waiting.length > 0;
}

/**
 * What the family may press on a conversation, by side, while it is open: the
 * staff side's rule (lib/requests/messages.ts), except that a family says
 * "Can't do it" only to something to do; a question they simply answer.
 */
export function familyActions(r: RequestSummary): ConversationActions {
  const actions = actionsFor(r);
  return { ...actions, decline: actions.decline && r.kind === "task" };
}

const QUICK = {
  yes: { code: "yes", label: "Yes", body: "Yes.", closes: false },
  no: { code: "no", label: "No", body: "No.", closes: false },
  thanks: { code: "thanks", label: "Thank you", body: "Thank you.", closes: false },
  thanksDone: { code: "thanks_done", label: "Thank you, that's all", body: "Thank you.", closes: true },
} as const satisfies Record<string, QuickReply>;

/**
 * The one-tap answers a conversation offers the family now: "Yes", "No" and
 * "Thank you" to the school's question while it is their turn; "Thank you,
 * that's all" once the school has answered the family's own question. None
 * once it is closed, or while the other side's answer is awaited, or on
 * something to do, which has its own buttons.
 */
export function quickReplies(r: RequestSummary): QuickReply[] {
  if (r.state !== "open") return [];
  if (r.side === "recipient") return r.kind === "question" && r.lastMessageSide === "asker" ? [QUICK.yes, QUICK.no, QUICK.thanks] : [];
  return r.lastMessageSide === "recipient" ? [QUICK.thanksDone] : [];
}

/** Who wrote a message, as the family's conversation names them: "You", "Rahat", or their name. */
export function familyAuthor(m: FamilyMessage, r: RequestSummary): string {
  if (m.side === "rahat") return MESSAGES_WORDS.conversation.rahat;
  if (m.mine) return MESSAGES_WORDS.conversation.you;
  return m.authorName ?? (m.side === "asker" ? r.askerName : (r.recipient?.name ?? "The office"));
}

/** The words a decline reason shows a family. */
export function familyDeclineWords(reason: (typeof FAMILY_DECLINE_REASONS)[number]): string {
  return DECLINE_WORDS[reason];
}

/**
 * The title a parent's message gets in the other person's list: its first
 * line that holds words, spaces made single, cut at a word with "…" past
 * FAMILY_TITLE_MAX characters. Empty for an empty message (sending refuses it).
 */
export function titleFrom(body: string): string {
  const line = body.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  const flat = line.replace(/\s+/g, " ").trim();
  if (flat.length <= FAMILY_TITLE_MAX) return flat;
  const cut = flat.slice(0, FAMILY_TITLE_MAX - 1);
  const space = cut.lastIndexOf(" ");
  const kept = (space >= FAMILY_TITLE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–—]+$/, "");
  return `${kept}…`.slice(0, REQUEST_LIMITS.title);
}

/** Where a parent writes a new message about a child, to someone already chosen when `to` is given. */
export function newMessageHref(childId: string | null, to?: string | null): string {
  const query = new URLSearchParams();
  if (childId) query.set("child", childId);
  if (to) query.set("to", to);
  const qs = query.toString();
  return qs ? `${FAMILY_NEW_MESSAGE_PATH}?${qs}` : FAMILY_NEW_MESSAGE_PATH;
}

/** Where one conversation opens; with `sent` just after sending, so it says whom it went to. */
export function conversationHref(requestId: string, sent = false): string {
  return `${FAMILY_MESSAGES_PATH}/${encodeURIComponent(requestId)}${sent ? "?sent=1" : ""}`;
}

/** One of the child's page's two "Ask" buttons: its words and whom it writes to. */
export type AskLink = { label: string; to: string };

/**
 * "Ask Ritu Sharma" and "Ask the office" for a child's page: the child's
 * Class teacher (not a co-Class teacher, while there is one), and the office
 * when someone admits children today, from the address book the child's
 * people route answered. Either is left out when the school has nobody there.
 */
export function askLinks(people: readonly RequestPerson[]): AskLink[] {
  const classTeachers = people.filter((p) => p.kind === "staff" && p.via === "class_teacher");
  const teacher = classTeachers.find((p) => !p.label?.startsWith("Co-")) ?? classTeachers[0] ?? null;
  const office = people.find((p) => p.kind === "office") ?? null;
  const links: AskLink[] = [];
  if (teacher) links.push({ label: FAMILY_MESSAGES_WORDS.ask.person(teacher.name), to: personValue(teacher) });
  if (office) links.push({ label: FAMILY_MESSAGES_WORDS.ask.office, to: personValue(office) });
  return links;
}

/** The person a "to" in the address names, among those the address book offers; null for anyone else. */
export function chosenPerson<T extends Pick<RequestPerson, "kind" | "staffId" | "studentId" | "departmentId">>(people: readonly T[], to: string | null): T | null {
  if (!to) return null;
  return people.find((p) => p.kind !== "family" && personValue(p) === to) ?? null;
}
