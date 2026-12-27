/**
 * The Messages pages for staff (capability 3, R4; docs/communication.md,
 * the owner's answers 20 and 21 of 9 November 2026): the words they say and
 * the rules they draw by, kept pure so a test reads them without a database
 * or a browser.
 *
 * THE LIST holds every conversation the person sent or received, open ones
 * first, then the newest (lib/requests/read.ts orders them). Someone in a
 * department (the Office, Finance) also reads the messages sent to it there,
 * and the admin reads every department's (migration 20261121180000), with two
 * more views of them: "Nobody handling yet", the open ones nobody is handling,
 * grouped by department, and "You're handling", their own. A department's
 * head, and the admin, have a third: "Everything open", every open message to
 * the departments they run with how long each has waited, the longest first
 * (D4, part two). There is no button
 * to press (the owner, 21 November 2026): the first in the department to open
 * one, answer it or say "I'll do it" is handling it, and the others are told
 * who is ("Ms Kapoor is handling this") and may still write (warned, never
 * locked). The admin, reading a department they are not in, handles an item
 * by answering it, not by opening it.
 *
 * A CONVERSATION shows what each side may press while it is open: either side
 * writes again and marks it done; the asker takes it back; the recipient
 * declines with a reason, and takes on something to do with "I'll do it".
 * On a department's open message, its head or the admin hands it to someone
 * else in the department ("Hand to", hand_request()), and whoever is handling
 * it, its head or the admin puts it back for the others ("Back to the
 * others", release_request()).
 * "Not now" belongs to the card in Rahat's inbox (R11), not to this page.
 * Once closed, a line says how: who marked it done, declined it or took it
 * back. Rahat's own lines (it moved, the seven quiet days, the register
 * taken) are messages of their own.
 *
 * Pure: no Supabase, no React.
 */

import { DECLINE_WORDS, type RequestKind, type RequestToJob } from "./compose";
import { isAbsenceNote } from "./absence";
import { requestNews } from "./news";
import type { RequestMessage, RequestState, RequestSummary } from "./read";

/** The views of the departments' messages, as the list's address names them (?view=). */
export const INBOX_VIEWS = ["all", "waiting", "mine", "open"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

/** The view an address asks for; anything else (an old "?view=not-taken" too) is the whole list. */
export function inboxView(value: unknown): InboxView {
  return typeof value === "string" && (INBOX_VIEWS as readonly string[]).includes(value) ? (value as InboxView) : "all";
}

export const MESSAGES_WORDS = {
  title: "Messages",
  intro: "Every conversation you sent or received, open ones first. Each one stays here.",
  newMessage: "New message",
  none: "No conversations yet. Press New message to write to a colleague, the office or a child's parents.",
  views: { all: "All", waiting: "Nobody handling yet", mine: "You're handling", open: "Everything open" } satisfies Record<InboxView, string>,
  viewsLabel: "Which conversations",
  noneWaiting: "Every message to your departments has someone handling it.",
  noneMine: "You aren't handling any of your departments' messages.",
  noneOpen: (admin: boolean) => (admin ? "Nothing is open in any department." : "Nothing is open in the departments you head."),
  /** Above "Everything open": whose messages these are, and what the head does from here. */
  openLine: (admin: boolean) =>
    `Every open message to ${admin ? "every department" : "the departments you head"}, the longest waiting first. Open one to hand it to someone else in its department, or to put it back for the others.`,
  /** How long a department's open message has waited since it reached the department. */
  waited: (since: string, now: number) => {
    const hours = Math.floor((now - Date.parse(since)) / 3_600_000);
    if (!Number.isFinite(hours) || hours < 1) return "Waiting under an hour";
    if (hours < 24) return hours === 1 ? "Waiting 1 hour" : `Waiting ${hours} hours`;
    const days = Math.floor(hours / 24);
    return days === 1 ? "Waiting 1 day" : `Waiting ${days} days`;
  },
  /** Under the intro, for someone in a department: what reaches them and how handling works. */
  departmentsLine: (names: readonly string[]) =>
    `Messages to ${listInWords(names)} reach everyone in ${names.length === 1 ? "it" : "them"}. Whoever opens one first is handling it, and the others see who is.`,
  /** The admin's own line: every department's messages, and when the admin handles one. */
  adminLine:
    "As the admin, you also read every department's messages. Opening one of a department you aren't in doesn't make you the one handling it; answering it does.",
  /** A group's heading in "Nobody handling yet": "Finance · 2". */
  groupHeading: (department: string, n: number) => `${department} · ${n}`,
  kinds: { question: "A question", task: "Something to do" } satisfies Record<RequestKind, string>,
  /** A family's absence note, in place of "A question": it tells, and closes as it is sent (#765). */
  absenceNote: "A note from a parent",
  states: { open: "Open", done: "Done", declined: "Declined", expired: "Closed", withdrawn: "Taken back" } satisfies Record<RequestState, string>,
  yourTurn: "Your turn",
  toOffice: "To the office",
  to: (name: string, label: string | null) => (label ? `To ${name}, ${label}` : `To ${name}`),
  from: (name: string) => `From ${name}`,
  /** A department's message, read by someone in it: "From Meera Iyer, to the office", "From Meera Iyer, to Finance". */
  fromTo: (name: string, department: string) => `From ${name}, to ${department}`,
  about: (child: string) => `About ${child}`,
  neededBy: (day: string) => `Needed by ${day}`,
  nobodyHandling: "Nobody handling yet",
  youreHandling: "You're handling this",
  handling: (name: string) => `${name} is handling this`,
  handledByYou: "Handled by you",
  handledBy: (name: string) => `Handled by ${name}`,
  aColleague: "a colleague",
  /** Someone whose name can't be read, at the start of a line. */
  aColleagueStart: "A colleague",
  conversation: {
    back: "Messages",
    sent: (to: string) => `Sent to ${to}.`,
    closes: (day: string) => `If nobody writes, Rahat closes it on ${day}.`,
    you: "You",
    /** Who closed it from the asking side, when it was another of the family's parents who never wrote on it (#934). */
    yourFamily: "Your family",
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
    doneConfirm: "Mark done",
    withdraw: "Take back",
    withdrawAsk: "Take this back? It closes, and they no longer need to answer. Your words stay.",
    withdrawConfirm: "Take back",
    decline: "Decline",
    declineLegend: "Why are you declining?",
    declineWords: "Say why",
    declineWordsHint: "They see it with the reason. Up to 500 characters.",
    declineWordsOptional: "Optional",
    declineConfirm: "Decline",
    goBack: "Go back",
    working: "One moment…",
    /** Opening it made it the person's: "You're handling this for Finance." */
    handlingYou: (department: string) => `You're handling this for ${department}.`,
    /** Someone else in the department is handling it. */
    handlingOther: (name: string) => `${name} is handling this. You can still write here, so check with them first.`,
    /** Its asker's line, once someone in the department is handling it. */
    handlingForAsker: (name: string) => `${name} is handling this.`,
    /** The admin, reading a department's request from outside it, while nobody is handling it. */
    nobodyHandlingOutside: (department: string) => `Nobody in ${department} is handling this yet. If you answer it, you're handling it.`,
    /** "Hand to", for the department's head and the admin. */
    handTo: "Hand to",
    handToHint: (department: string) => `Someone else in ${department} today. It shows in their Waiting for you.`,
    handChoose: "Choose someone",
    handOver: "Hand over",
    handNobody: (department: string) => `Nobody else in ${department} is on Rahat today to hand it to.`,
    /** "Hand back": the person handling it, the head or the admin lets it go. */
    backToOthers: "Hand back",
    backHint: (department: string, mine: boolean) =>
      mine
        ? `Not one for you after all? It goes back under Nobody handling yet, for everyone in ${department}.`
        : `It goes back under Nobody handling yet, for everyone in ${department}.`,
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
    findLabel: "Find child",
    findHint: "Type at least two letters of the name or the admission number.",
    findNone: "No child within your reach matches that.",
    findMore: "More children match. Type more of the name.",
    chosen: (name: string) => `About ${name}`,
    change: "Change",
    notAbout: "No child",
    toLegend: "To",
    toFilter: "Find colleague",
    toFilterHint: "Type a name to find anyone at the school.",
    toNone: "Nobody matches that name.",
    toEmpty: "There's nobody you can write to here yet.",
    toMore: (n: number) => `${n} more. Type a name to find them.`,
    // The office is the Office department's people today (20261121180000),
    // and screens say who is handling an item, never who took it.
    officeHint: "Everyone in the Office. Whoever opens it first is handling it.",
    /** Under a department in the picker, with what it is for when the school says. */
    departmentHint: (purpose: string | null) =>
      purpose && purpose.replace(/[.\s]+$/, "")
        ? `${purpose.replace(/[.\s]+$/, "")}. Everyone in it can read it; whoever opens it first is handling it.`
        : "Everyone in it can read it; whoever opens it first is handling it.",
    /**
     * Under the department when a salary question goes to it (the principal's Ask about a late one): inside it only
     * those who look after salaries, and the admin, read it (audit F-129, migration 20261222060000).
     */
    salaryDepartmentHint: (purpose: string | null) =>
      purpose && purpose.replace(/[.\s]+$/, "")
        ? `${purpose.replace(/[.\s]+$/, "")}. Only those in it who look after salaries can read it.`
        : "Only those in it who look after salaries can read it.",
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

/** "the office and Finance", "the office, Finance and Medical". */
function listInWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Whether a request went to a department, the office (the Office department) included. */
export function isDepartmentKind(recipient: RequestSummary["recipient"]): boolean {
  return recipient?.kind === "office" || recipient?.kind === "department";
}

/** A department's message, read by someone in it or by the admin: the person is on its receiving side. */
export function isDepartmentRequest(r: RequestSummary): boolean {
  return r.side === "recipient" && isDepartmentKind(r.recipient);
}

/** A question the person's own family wrote from the parent side, read on the staff side (#934). */
export function fromOwnFamily(r: Pick<RequestSummary, "askerKind" | "side">): boolean {
  return r.askerKind === "family" && r.side === "asker";
}

/** Whether a conversation reached this member of staff by name, rather than through a department they are in. */
export function reachedByName(r: Pick<RequestSummary, "recipient">, staffId: string): boolean {
  return r.recipient?.kind === "staff" && r.recipient.staffId === staffId;
}

/**
 * A question the person's own family wrote, never theirs to answer or chase as
 * staff, whichever lists show it. An absence note that reached them by name as
 * the child's Class teacher is not one: its attendance register note is
 * theirs to add.
 */
export function ownFamilysQuestion(r: RequestSummary, staffId: string): boolean {
  return fromOwnFamily(r) && !(isAbsenceNote(r) && reachedByName(r, staffId));
}

/**
 * Whether a conversation belongs on a member of staff's own lists: Messages'
 * "All", Waiting for you, the bell, the Rahat bar's list and a leaver's
 * questions. A question their own family wrote from the parent side does
 * not: it lives on their parent side, and opened on the staff side (from the
 * child's page, a class attendance page or a link) it shows as theirs, with
 * no Decline, no reply as the office and no claim (#934; the coordinator's
 * choice (a), 22 December 2026). The one kept is a family's absence note that
 * reached them by name as the child's Class teacher: adding it to the
 * attendance register's note stays theirs (the coordinator's choice 2). Someone
 * whose parent pages list no child any more has no parent side to open, so
 * theirs stays here (#1593), as does a question about the one child whose
 * family pages their answer on the consent page keeps closed.
 */
export function onStaffLists(r: RequestSummary, staffId: string): boolean {
  return r.noParentSide === true || !ownFamilysQuestion(r, staffId);
}

/** One of the office's shared requests, read on the office's side (for what only the office does, such as a parent's sign-in). */
export function isOfficeRequest(r: RequestSummary): boolean {
  return r.side === "recipient" && r.recipient?.kind === "office";
}

/** The department a request went to, inside a sentence: "the office", "Finance". */
export function departmentInWords(recipient: RequestSummary["recipient"]): string {
  return !recipient || recipient.kind === "office" ? "the office" : recipient.name;
}

/** The same at the start of a heading: "The office", "Finance". */
export function departmentHeading(recipient: RequestSummary["recipient"]): string {
  return !recipient || recipient.kind === "office" ? "The office" : recipient.name;
}

/** An open department's message nobody is handling yet, on its receiving side. */
function waitsForSomeone(r: RequestSummary): boolean {
  return isDepartmentRequest(r) && r.state === "open" && r.recipient!.claimedBy === null;
}

/**
 * Whether the person runs a department's list: they head it today, or they
 * are the admin, who may do anything inside the school (the owner, 21
 * November 2026). hand_request() and release_request() check it again.
 */
export type RunsDepartment = (departmentId: string) => boolean;

/**
 * The conversations a view shows; the whole list for "all". "Everything
 * open" is every open message to a department the person runs, the longest
 * waiting first (since it reached the department).
 */
export function inView(list: readonly RequestSummary[], view: InboxView, staffId: string, runs: RunsDepartment = () => false): RequestSummary[] {
  if (view === "waiting") return list.filter(waitsForSomeone);
  if (view === "mine") return list.filter((r) => isDepartmentRequest(r) && r.recipient!.claimedBy === staffId);
  if (view === "open") {
    return list
      .filter((r) => isDepartmentRequest(r) && r.state === "open" && r.recipient!.departmentId !== null && runs(r.recipient!.departmentId))
      .sort((a, b) => a.recipient!.reachedAt.localeCompare(b.recipient!.reachedAt));
  }
  return [...list];
}

/** Whether the person may hand a department's open message to someone else in it: its head today, or the admin. */
export function mayHand(r: RequestSummary, runs: RunsDepartment): boolean {
  return isDepartmentRequest(r) && r.state === "open" && r.recipient!.departmentId !== null && runs(r.recipient!.departmentId);
}

/**
 * Whether the person may put a department's open message back for the
 * others: someone is handling it, and it is them, or they run the
 * department. (Whoever handles it reads the department's work, or the
 * database refuses: release_request().)
 */
export function mayRelease(r: RequestSummary, staffId: string, runs: RunsDepartment): boolean {
  if (!isDepartmentRequest(r) || r.state !== "open" || r.recipient!.claimedBy === null) return false;
  return r.recipient!.claimedBy === staffId || mayHand(r, runs);
}

/** How many open department messages nobody is handling, for the "Nobody handling yet" view's count. */
export function waitingCount(list: readonly RequestSummary[]): number {
  return list.filter(waitsForSomeone).length;
}

/**
 * A view's conversations in groups by department, each department once in
 * the order it first appears (the view's own order), for "Nobody handling
 * yet" and "Everything open". Every conversation in it is a department's.
 */
export function byDepartment(list: readonly RequestSummary[]): { key: string; heading: string; items: RequestSummary[] }[] {
  const groups = new Map<string, { key: string; heading: string; items: RequestSummary[] }>();
  for (const r of list) {
    const key = r.recipient?.departmentId ?? r.recipient?.kind ?? "office";
    const group = groups.get(key) ?? { key, heading: departmentHeading(r.recipient), items: [] };
    group.items.push(r);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** With whom, as a row says it: "To Ritu Sharma, Class teacher of 8-B", "To Finance", "From Meera Iyer, to the office". */
export function withWhom(r: RequestSummary): string {
  if (r.side === "asker") {
    if (!r.recipient || r.recipient.kind === "office") return MESSAGES_WORDS.toOffice;
    return MESSAGES_WORDS.to(r.recipient.name, r.recipient.label);
  }
  return isDepartmentRequest(r) ? MESSAGES_WORDS.fromTo(r.askerName, departmentInWords(r.recipient)) : MESSAGES_WORDS.from(r.askerName);
}

/**
 * Who is handling a department's message, as a row says it. On its
 * receiving side: nobody yet (while open), the person, or whom. To its asker
 * (a member of staff): whom, once someone is; nothing while nobody is. Once
 * closed, who handled it. Null for anything else.
 */
export function handlingLine(r: RequestSummary, staffId: string, names: ReadonlyMap<string, string>): string | null {
  if (!isDepartmentKind(r.recipient)) return null;
  const by = r.recipient!.claimedBy;
  const open = r.state === "open";
  if (by === null) return open && r.side === "recipient" ? MESSAGES_WORDS.nobodyHandling : null;
  if (by === staffId) return open ? MESSAGES_WORDS.youreHandling : MESSAGES_WORDS.handledByYou;
  const name = names.get(by);
  return open ? MESSAGES_WORDS.handling(name ?? MESSAGES_WORDS.aColleagueStart) : MESSAGES_WORDS.handledBy(name ?? MESSAGES_WORDS.aColleague);
}

/**
 * Whether the conversation waits on the person: the same rule as "Waiting
 * for you" (lib/requests/news.ts). `departments` are those the person is in
 * today, whose messages nobody is handling wait for them.
 */
export function isYourTurn(r: RequestSummary, staffId: string, today: string, departments: { has(departmentId: string): boolean }, admin = false): boolean {
  return requestNews([r], { today, staffId, departments, admin, href: () => "" }).waiting.length > 0;
}

/** What the person may press on a conversation, by their side, while it is open. */
export type ConversationActions = { reply: boolean; accept: boolean; done: boolean; decline: boolean; withdraw: boolean };

export function actionsFor(r: RequestSummary, staffId?: string): ConversationActions {
  if (r.state !== "open") return { reply: false, accept: false, done: false, decline: false, withdraw: false };
  if (r.side === "asker") return { reply: true, accept: false, done: true, decline: false, withdraw: true };
  // On a department's item, "I'll do it" is said by whoever is handling it, or by anyone while nobody is
  // (accept_request(), migration 20261122050000): never over a colleague who is handling it.
  const held = isDepartmentKind(r.recipient) && r.recipient!.claimedBy !== null && r.recipient!.claimedBy !== staffId;
  return { reply: true, accept: r.kind === "task" && !r.recipient?.accepted && !held, done: true, decline: true, withdraw: false };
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
 * Who closed a conversation from its asking side, said to a member of staff who reads it as its asker: "You" only
 * for what they pressed themselves. Ms Rao reads her family's notes about Kabir as their asker (#934), so the
 * father's Take back or his reason, which closes as it is sent, is his, by the name on his messages, and "Your
 * family" for a parent who never wrote on it. Who closed it is kept (requests.closed_by); unknown, it is "You".
 */
function askingCloser(r: RequestSummary, me: { userId: string; messages: readonly RequestMessage[] }): string {
  const words = MESSAGES_WORDS.conversation;
  if (r.closedBy === null || r.closedBy === me.userId) return words.you;
  return me.messages.find((m) => m.side === "asker" && m.authorUserId === r.closedBy)?.authorName ?? words.yourFamily;
}

/**
 * How a closed conversation ended, from where the person stands: "Ritu Sharma
 * declined it: Not mine to answer.", "You marked this done." Null while it is
 * open, and when Rahat closed it, since Rahat's own line says so. On the staff
 * side `me` (the reader's sign-in and the conversation's messages) says whose
 * the asking side's Done or Take back was; a family's parent side reads its
 * own family's as "You", as before.
 */
export function closingLine(r: RequestSummary, me?: { userId: string; messages: readonly RequestMessage[] }): string | null {
  const words = MESSAGES_WORDS.conversation;
  const by = (side: "asker" | "recipient" | "rahat" | null) =>
    side === "asker" && r.side === "asker" && me !== undefined ? askingCloser(r, me) : side === r.side ? words.you : otherSide(r);
  if (r.state === "done") return r.closedSide === "rahat" || r.closedSide === null ? null : words.closedDone(by(r.closedSide));
  if (r.state === "withdrawn") return words.closedWithdrawn(by("asker"));
  if (r.state === "declined") {
    const reason = r.declineReason ? DECLINE_WORDS[r.declineReason] : null;
    const why = r.declineReason === "other" ? r.declineWords : [reason, r.declineWords].filter(Boolean).join(": ");
    return `${words.closedDeclined(by("recipient"))}${why ? `: ${why}` : ""}.`;
  }
  return null;
}

/**
 * Whether the "I'll do it" line shows, and in whose words: the recipient took
 * on something to do. On a department's item it was said by whoever is
 * handling it (migration 20261122050000, #948), so only they read "You";
 * everyone else in the department reads their name, from `me` (the reader's
 * user id and the staff names the page read).
 */
export function acceptedLine(r: RequestSummary, me?: { userId: string; names: ReadonlyMap<string, string> }): string | null {
  if (r.kind !== "task" || !r.recipient?.accepted) return null;
  const words = MESSAGES_WORDS.conversation;
  if (r.side !== "recipient") return words.accepted(r.recipient.name ?? MESSAGES_WORDS.aColleague);
  if (!isDepartmentKind(r.recipient) || (me !== undefined && r.recipient.acceptedBy === me.userId)) return words.accepted(words.you);
  const by = r.recipient.claimedBy;
  return words.accepted((by !== null ? me?.names.get(by) : undefined) ?? MESSAGES_WORDS.aColleagueStart);
}

/** One person the New message picker offers, as lib/requests/read.ts reads them; a department is offered as one. */
export type PickerPerson = {
  kind: "staff" | "office" | "family" | "department";
  staffId: string | null;
  studentId: string | null;
  departmentId: string | null;
  name: string;
  label: string | null;
  sortOrder: number;
};

/** A person's value in the picker: "office", "family:<child>", "staff:<id>", "department:<id>". */
export function personValue(p: Pick<PickerPerson, "kind" | "staffId" | "studentId" | "departmentId">): string {
  if (p.kind === "staff") return `staff:${p.staffId}`;
  if (p.kind === "family") return `family:${p.studentId}`;
  if (p.kind === "department") return `department:${p.departmentId}`;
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
/**
 * The line under a choice in the New message picker: who can read it. A department asked for its Payslips job (the
 * principal's Ask about a late salary question, lateAskRoute() in lib/requests/late.ts) is read inside only by those
 * who look after salaries, so it says so rather than "everyone in it" (audit F-034 b and F-129, 20261222220000).
 */
export function pickerHint(p: Pick<PickerPerson, "kind" | "label">, toJob: RequestToJob | null | undefined): string | null {
  const w = MESSAGES_WORDS.compose;
  if (p.kind === "office") return w.officeHint;
  if (p.kind === "family") return w.familyHint;
  if (p.kind === "department") return toJob === "payslips" ? w.salaryDepartmentHint(p.label) : w.departmentHint(p.label);
  return p.label;
}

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
