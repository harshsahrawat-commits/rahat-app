/**
 * A message to someone at the school, and a reply on a conversation, as
 * Rahat proposes them (capability 3, R11; docs/communication.md,
 * "Where a person meets it"): "Ask the office whether Aarav's TC form came
 * in" becomes a card, "Send this to the office?", with whom it goes to, the
 * title and the words Rahat wrote, and any needed-by day; "Tell Ritu I'll
 * take 3-A" becomes "Reply to Ritu Sharma" with the words. Approve sends it
 * through Messages' own actions (app/actions/requests.ts), as pressing Send
 * on New message or on the conversation would, marked as words Rahat drafted
 * and the person approved.
 *
 * Nothing is sent in a person's name without their tap (the plan's
 * "Never"). A message once sent reaches the other person's Messages and
 * their Waiting for you at once, so the card says before the tap that it
 * can't be called back, and has no Undo; while a request is open its asker
 * can still take it back in Messages, as for any conversation.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { REQUEST_KINDS, REQUEST_LIMITS } from "@/lib/requests/compose";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import { dayInWords } from "../cards";
import type { ChangeSpec } from "./spec";

export const MESSAGE_TOOL = "draft_message";
export const REPLY_TOOL = "draft_reply";

const oneLine = z
  .string()
  .trim()
  .min(1)
  .max(REQUEST_LIMITS.title)
  .regex(/^[^\r\n]*$/, "one line");
const words = z.string().trim().min(1).max(REQUEST_LIMITS.body);
/** The longest note Rahat leaves under a reply it drafted around a blank. */
export const REPLY_NEEDS_MAX = 300;

export const MessageDraft = z
  .object({
    // A colleague, the office, a family, or one of the school's other
    // departments (Finance, Medical), as the New message picker offers them
    // (docs/departments.md, "Departments in the Rahat bar").
    toKind: z.enum(["staff", "office", "family", "department"]),
    /** The colleague it goes to; null for the office, a department and a family. */
    toStaffId: z.guid().nullable(),
    /** The department it goes to; absent on cards made before the bar wrote to one. */
    toDepartmentId: z.guid().nullish(),
    /** Whom it reaches, as the address book names them: "Ritu Sharma", "The office", "Finance", "Aarav Test's parents"; for a family that holds the child's recorded name, which has no limit, so no cap (#1413). */
    to: z.string().trim().min(1),
    /** "Class teacher of 4-A"; null when the address book gives none, and for a department. */
    toLabel: z.string().trim().min(1).max(200).nullable(),
    kind: z.enum(REQUEST_KINDS),
    title: oneLine,
    body: words,
    /** The child it is about: needed to write to a family, and to a child's teachers by their role. */
    aboutStudentId: z.guid().nullable(),
    /** The child's name as the school recorded it, which has no limit (#1413). */
    aboutName: z.string().trim().min(1).nullable(),
    neededBy: z.iso.date().nullable(),
  })
  .refine((m) => (m.toKind === "staff") === (m.toStaffId !== null), { message: "a colleague is named by their staff id, and only a colleague" })
  .refine((m) => (m.toKind === "department") === (m.toDepartmentId != null), { message: "a department is named by its id, and only a department" })
  .refine((m) => m.toKind !== "family" || m.aboutStudentId !== null, { message: "a family is written to about its child" })
  .refine((m) => (m.aboutStudentId === null) === (m.aboutName === null), { message: "the child comes with their name" });
export type MessageDraft = z.infer<typeof MessageDraft>;

export const ReplyDraft = z.object({
  requestId: z.guid(),
  /** The other side of the conversation: "Ritu Sharma", "the office", "Pooja Mehta", or a family named by its child's recorded name, which has no limit (#1413). */
  to: z.string().trim().min(1),
  /** The conversation's title, for the card. */
  title: z.string().trim().min(1).max(REQUEST_LIMITS.title),
  body: words,
  /**
   * Rahat's one line on what the reply still needs from the person and why,
   * when it drafted around something its reads didn't find: "Your records
   * don't say which chapters Friday's test covers." (#727), or on what a
   * reply Rahat prepared left out of what the message asked. Absent on a
   * reply the person dictated, and on cards made before it existed.
   */
  needs: z.string().trim().min(1).max(REPLY_NEEDS_MAX).regex(/^[^\r\n]*$/, "one line").nullish(),
});
export type ReplyDraft = z.infer<typeof ReplyDraft>;

/**
 * A blank Rahat left in a reply for the person to fill in: a few words in
 * square brackets, "[which chapters]" or "[Yes, I can / Sorry, I can't]".
 */
const BLANK = /\[[^[\]\r\n]{1,120}\]/g;

/** The blanks still in a reply's words, as written: none once the person has filled them in. */
export function blanksIn(body: string): string[] {
  return body.match(BLANK) ?? [];
}

export const REPLY_WORDS = {
  /** Under the reply on the card: why Rahat left a blank. */
  needs: (needs: string) => `Rahat's note: ${needs}`,
  /** Why Send waits: the blanks still in the words. */
  fillIn: (blanks: readonly string[]) => `Fill in ${blanks.join(", ")} before you send it. Press Edit to change the words.`,
  /** Edit's line under the box while a blank remains. */
  fillInHint: "Replace each part in square brackets with your answer.",
} as const;

/** "the office", or the name as the address book gives it, inside a sentence. */
export function toWords(m: Pick<MessageDraft, "toKind" | "to">): string {
  return m.toKind === "office" ? "the office" : m.to;
}

/** "To Ritu Sharma, Class teacher of 4-A", as the conversation's own line reads. */
function toLine(m: Pick<MessageDraft, "toKind" | "to" | "toLabel">): string {
  return m.toKind === "office" ? MESSAGES_WORDS.toOffice : MESSAGES_WORDS.to(m.to, m.toLabel);
}

export const MESSAGE_WORDS = {
  cannotUndo: "Once it is sent, it can't be called back. While it is open, you can take it back in Messages.",
  /** Under a department on the card, as the New message picker says it. */
  department: (name: string) => `Everyone in ${name} can read it; whoever opens it first is handling it.`,
  task: "Something to do: they can say they'll do it, or decline with a reason.",
} as const;

export const messageChange: ChangeSpec<MessageDraft> = {
  tool: MESSAGE_TOOL,
  title: "Send this?",
  schema: MessageDraft,
  lines: (m) => [
    toLine(m),
    ...(m.toKind === "department" ? [MESSAGE_WORDS.department(m.to)] : []),
    ...(m.aboutName && m.toKind !== "family" ? [MESSAGES_WORDS.about(m.aboutName)] : []),
    m.title,
    m.body,
    ...(m.kind === "task" ? [MESSAGE_WORDS.task] : []),
    ...(m.neededBy ? [MESSAGES_WORDS.neededBy(dayInWords(m.neededBy))] : []),
  ],
  fields: [
    { key: "title", label: "Title", kind: "text", hint: "A few words they'll see in their list." },
    { key: "body", label: "Message", kind: "long" },
    { key: "neededBy", label: "Needed by", kind: "date", optional: true, hint: "A day they should answer or do it by. Leave it empty for none." },
  ],
  approve: {
    label: (m) => `Send to ${toWords(m)} now`,
    cannotUndo: MESSAGE_WORDS.cannotUndo,
  },
};

export const replyChange: ChangeSpec<ReplyDraft> = {
  tool: REPLY_TOOL,
  title: "Reply",
  schema: ReplyDraft,
  lines: (r) => [`On "${r.title}"`, r.body, ...(r.needs ? [REPLY_WORDS.needs(r.needs)] : [])],
  fields: (r) => [{ key: "body", label: "Your reply", kind: "long", ...(blanksIn(r.body).length > 0 ? { hint: REPLY_WORDS.fillInHint } : {}) }],
  approve: {
    label: (r) => `Send to ${r.to} now`,
    cannotUndo: "Once it is sent, it can't be called back.",
  },
  ready: (r) => {
    const blanks = blanksIn(r.body);
    return blanks.length > 0 ? REPLY_WORDS.fillIn(blanks) : null;
  },
};

/** At most 200 characters, as `rahat_cards.title` keeps them: a family's name can run longer (#1413). */
const cardTitle = (title: string) => (title.length <= 200 ? title : `${title.slice(0, 199)}…`);

/** A message card's title: "Send this to Ritu Sharma?". */
export const messageTitle = (m: Pick<MessageDraft, "toKind" | "to">) => cardTitle(`Send this to ${toWords(m)}?`);

/** A reply card's title: "Reply to Ritu Sharma". */
export const replyTitle = (to: string) => cardTitle(`Reply to ${to}`);

/** At most 300 characters, as `rahat_steps.summary` keeps them, the title cut first. */
function within(head: string, title: string, tail: string): string {
  const shown = title.replace(/\s+/g, " ").trim();
  const room = 300 - head.length - tail.length - 2;
  const cut = shown.length <= room ? shown : `${shown.slice(0, Math.max(1, room - 1))}…`;
  const line = `${head}"${cut}"${tail}`;
  return line.length <= 300 ? line : `${line.slice(0, 299)}…`;
}

/** "What Rahat did for you": `Sent "Aarav's TC form" to the office`. */
export function messageSummary(m: Pick<MessageDraft, "toKind" | "to" | "title">): string {
  return within("Sent ", m.title, ` to ${toWords(m)}`);
}

/** "What Rahat did for you": `Replied to Ritu Sharma on "Take 3-A's register"`. */
export function replySummary(r: Pick<ReplyDraft, "to" | "title">): string {
  return within(`Replied to ${r.to} on `, r.title, "");
}
