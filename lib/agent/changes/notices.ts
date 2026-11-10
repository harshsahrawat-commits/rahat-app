/**
 * Sending a notice (docs/build-plan.md, decision 6; the notices pages):
 * "Tell 3-A's parents the PTM is on Saturday at 10" becomes a card, "Send a
 * notice", with who it goes to and how many it reaches today, the title and
 * the words Rahat wrote, and any deadline. Once approved it is sent by the
 * notices page's own action, as pressing Send on "Write a notice" would send
 * it.
 *
 * The Rahat bar, pull request 11 (the owner's decision 16, 3 November 2026):
 * Rahat drafts a notice's words; the sender reads them, edits them if they
 * like, and sends. There is no draft to keep: the card's button reads "Send
 * to 32 families now" (the owner, 6 November 2026, #622). Remarks stay the teacher's own words, so nothing here
 * writes one. A notice once sent reaches every family's home page and bell
 * at once, so it cannot be called back (decision 2: "an email already sent
 * cannot be undone, and the card says so before the tap"): the card says so,
 * and has no Undo. The sender can still withdraw it on its page under
 * Notices, as for any notice.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { NOTICE_AUDIENCES, NOTICE_LIMITS, peopleCount, reachesParents, targetsFor } from "@/lib/notices/compose";
import { dayInWords } from "../cards";
import type { ChangeSpec } from "./spec";

export const NOTICE_TOOL = "draft_notice";

export const NoticeDraft = z
  .object({
    audience: z.enum(NOTICE_AUDIENCES),
    /** What it goes to, by id: Classes, a Section, a teaching group, a child or a subject; none for the whole school or all staff. */
    targets: z.array(z.guid()).max(100),
    /** Who it is to, in the words the people reached see: "Parents of 3-A". */
    to: z.string().trim().min(1).max(300),
    /** How many it reached when Rahat proposed the card. */
    reaches: z.number().int().min(0),
    /** Of those, the children with no parent on Rahat yet. */
    noSignIn: z.number().int().min(0),
    title: z
      .string()
      .trim()
      .min(1)
      .max(NOTICE_LIMITS.title)
      .regex(/^[^\r\n]*$/, "one line"),
    body: z.string().trim().max(NOTICE_LIMITS.body),
    dueOn: z.iso.date().nullable(),
    urgent: z.boolean(),
    /**
     * Ask for a reply: only on a notice to one child's parents. Rahat no longer
     * proposes it (requests, R10's second part: an answer from the family is a
     * message, draft_message); a card proposed before that change still sends
     * as it said, so it stays readable here, false when absent.
     */
    asksReply: z.boolean().default(false),
  })
  .refine((n) => !n.asksReply || n.audience === "child", { message: "only one child's parents are asked for a reply" })
  .refine(
    (n) => {
      const shape = targetsFor(n.audience);
      return shape === "none" ? n.targets.length === 0 : shape === "one" ? n.targets.length === 1 : n.targets.length > 0;
    },
    { message: "the targets do not fit the audience" },
  );
export type NoticeDraft = z.infer<typeof NoticeDraft>;

export const noticeChange: ChangeSpec<NoticeDraft> = {
  tool: NOTICE_TOOL,
  title: "Send a notice",
  schema: NoticeDraft,
  lines: (n) => {
    const parents = reachesParents(n.audience);
    const off = parents && n.noSignIn > 0 ? `; ${n.noSignIn} of them ${n.noSignIn === 1 ? "has" : "have"} no parent on Rahat yet` : "";
    return [
      `To ${n.to}: ${peopleCount(n.reaches, parents)} today${off}`,
      n.title,
      ...(n.body ? [n.body] : []),
      ...(n.dueOn ? [`Deadline: ${dayInWords(n.dueOn)}`] : []),
      ...(n.urgent ? ["Marked Urgent, so it goes to the top of their list. Edit to untick it."] : []),
      ...(n.asksReply ? ["Asks the family for a reply"] : []),
    ];
  },
  fields: [
    { key: "title", label: "Title", kind: "text", hint: "The short line everyone sees first." },
    { key: "body", label: "The notice", kind: "long" },
    { key: "dueOn", label: "Deadline", kind: "date", optional: true, hint: "If they need to do something by a day. Leave it empty for none." },
    // Rahat ticks it by the notices page's own rule; the sender can untick it
    // before sending, since a sent notice cannot be called back.
    { key: "urgent", label: "Urgent", kind: "check", hint: "They must know it or act on it today or tomorrow. It goes to the top of their list." },
  ],
  // Rahat keeps no drafts of a notice: staff send one in one sitting, so the
  // card is the send, and its button says so (the owner, 6 November 2026,
  // answering #622).
  approve: {
    label: (n) => `Send to ${peopleCount(n.reaches, reachesParents(n.audience))} now`,
    cannotUndo: "Once it is sent, it cannot be called back.",
  },
};

/** A card's title: "Send a notice to Parents of 3-A". */
export const noticeTitle = (to: string) => `Send a notice to ${to}`;

/**
 * The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at
 * most 300 characters): "Sent "PTM on Saturday" to Parents of 3-A, 32
 * families".
 */
export function noticeSummary(n: Pick<NoticeDraft, "title" | "to" | "audience">, recipients: number): string {
  const tail = ` to ${n.to}, ${peopleCount(recipients, reachesParents(n.audience))}`;
  const title = n.title.replace(/\s+/g, " ").trim();
  const room = 300 - `Sent ""`.length - tail.length;
  const shown = title.length <= room ? title : `${title.slice(0, Math.max(1, room - 1))}…`;
  const line = `Sent "${shown}"${tail}`;
  return line.length <= 300 ? line : line.slice(0, 299) + "…";
}
