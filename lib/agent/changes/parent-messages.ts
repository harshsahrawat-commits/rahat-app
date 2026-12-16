/**
 * A parent's message to the school, and a parent's reply on a conversation,
 * as Rahat proposes them in the parent's own Rahat (capability 3, R11;
 * docs/communication.md: step 3 of the owner's example, "nobody knows
 * yet", after Rahat looked first in what the parent may read and found
 * nothing). "Ask Aarav's Hindi teacher what chapters are in next week's
 * test" becomes "Send this to Meera Iyer?" with the words Rahat wrote; the
 * parent's Approve sends it as their own Messages' Send would.
 *
 * A parent writes only questions, only about their own child, and only to
 * the people the address book offers them for that child (request_people();
 * the owner's answer 20 of 9 November 2026): the child's Class teacher and
 * subject teachers, the office, the principal, and the school's other staff
 * when the school allows. The title is made from the words, as on the
 * parent's own New message (lib/requests/family-messages.ts, titleFrom). A
 * message once sent can't be called back, so the card says so and has no
 * Undo.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { REQUEST_LIMITS } from "@/lib/requests/compose";
import { MESSAGES_WORDS } from "@/lib/requests/messages";
import type { ChangeSpec } from "./spec";

export const PARENT_MESSAGE_TOOL = "message_school";
export const PARENT_REPLY_TOOL = "reply_to_school";

const words = z.string().trim().min(1).max(REQUEST_LIMITS.body);

export const ParentMessage = z
  .object({
    /** A parent writes to a member of staff or to the office, never to another family. */
    toKind: z.enum(["staff", "office"]),
    toStaffId: z.guid().nullable(),
    /** As the address book names them: "Meera Iyer", "The office". */
    to: z.string().trim().min(1).max(200),
    /** "Hindi teacher of 4-A"; null when the address book gives none. */
    toLabel: z.string().trim().min(1).max(200).nullable(),
    /** The parent's own child it is about, which every parent's message names. */
    /** Named as the school recorded the child, which has no limit, so no cap (#1413). */
    child: z.object({ id: z.guid(), name: z.string().trim().min(1) }),
    body: words,
  })
  .refine((m) => (m.toKind === "staff") === (m.toStaffId !== null), { message: "a member of staff is named by their staff id, and only they are" });
export type ParentMessage = z.infer<typeof ParentMessage>;

export const ParentReply = z.object({
  requestId: z.guid(),
  /** The school's side of the conversation: "Meera Iyer", "the office". */
  to: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(REQUEST_LIMITS.title),
  body: words,
});
export type ParentReply = z.infer<typeof ParentReply>;

const toWords = (m: Pick<ParentMessage, "toKind" | "to">) => (m.toKind === "office" ? "the office" : m.to);

export const PARENT_MESSAGE_WORDS = {
  cannotUndo: "Once it is sent, it can't be called back.",
} as const;

export const parentMessageChange: ChangeSpec<ParentMessage> = {
  tool: PARENT_MESSAGE_TOOL,
  title: "Send this?",
  schema: ParentMessage,
  lines: (m) => [m.toKind === "office" ? MESSAGES_WORDS.toOffice : MESSAGES_WORDS.to(m.to, m.toLabel), MESSAGES_WORDS.about(m.child.name), m.body],
  fields: [{ key: "body", label: "Message", kind: "long" }],
  approve: { label: (m) => `Send to ${toWords(m)} now`, cannotUndo: PARENT_MESSAGE_WORDS.cannotUndo },
};

export const parentReplyChange: ChangeSpec<ParentReply> = {
  tool: PARENT_REPLY_TOOL,
  title: "Reply",
  schema: ParentReply,
  lines: (r) => [`On "${r.title}"`, r.body],
  fields: [{ key: "body", label: "Your reply", kind: "long" }],
  approve: { label: (r) => `Send to ${r.to} now`, cannotUndo: PARENT_MESSAGE_WORDS.cannotUndo },
};

/** A parent's message card's title: "Send this to Meera Iyer?". */
export const parentMessageTitle = (m: Pick<ParentMessage, "toKind" | "to">) => `Send this to ${toWords(m)}?`;

/** At most 300 characters, as `rahat_steps.summary` keeps them. */
const within = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** "What Rahat did for you": "Wrote to Meera Iyer about Aarav Mehta". */
export function parentMessageSummary(m: Pick<ParentMessage, "toKind" | "to" | "child">): string {
  return within(`Wrote to ${toWords(m)} about ${m.child.name}`);
}

/** "What Rahat did for you": `Replied to Meera Iyer on "Hindi test chapters"`. */
export function parentReplySummary(r: Pick<ParentReply, "to" | "title">): string {
  return within(`Replied to ${r.to} on "${r.title}"`);
}
